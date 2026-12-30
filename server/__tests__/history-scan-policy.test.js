/**
 * @file Exercises the production server with automatic history scanning turned off.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { test } = require("node:test");
const { automaticHistoryScansEnabled } = require("../lib/history-scan-policy");

test("automatic history scanning is on by default and can be switched off", () => {
  const previous = process.env.DASHBOARD_AUTO_HISTORY_SCAN;
  try {
    delete process.env.DASHBOARD_AUTO_HISTORY_SCAN;
    assert.equal(automaticHistoryScansEnabled(), true);
    process.env.DASHBOARD_AUTO_HISTORY_SCAN = "1";
    assert.equal(automaticHistoryScansEnabled(), true);
    process.env.DASHBOARD_AUTO_HISTORY_SCAN = "0";
    assert.equal(automaticHistoryScansEnabled(), false);
  } finally {
    if (previous === undefined) delete process.env.DASHBOARD_AUTO_HISTORY_SCAN;
    else process.env.DASHBOARD_AUTO_HISTORY_SCAN = previous;
  }
});

test(
  "the disabled startup leaves source files unopened, serves existing data and honors explicit indexing",
  { timeout: 30000 },
  async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-history-policy-"));
    let child;
    let closed;
    t.after(async () => {
      if (child?.exitCode === null) child.kill("SIGTERM");
      await closed;
      fs.rmSync(root, { recursive: true, force: true });
    });
    const home = path.join(root, "home");
    const claude = path.join(home, ".claude");
    const codex = path.join(home, ".codex");
    const project = path.join(claude, "projects", "-synthetic-fixture");
    const rolloutDir = path.join(codex, "sessions", "2026", "01", "01");
    const data = path.join(root, "data");
    for (const directory of [data, project, rolloutDir])
      fs.mkdirSync(directory, { recursive: true });

    const sessionId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const main = path.join(project, sessionId + ".jsonl");
    const rollout = path.join(rolloutDir, "rollout-2026-01-01T00-00-00-" + sessionId + ".jsonl");
    fs.writeFileSync(
      main,
      JSON.stringify({
        type: "user",
        sessionId,
        uuid: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
        cwd: "/synthetic-fixture",
        timestamp: new Date().toISOString(),
        message: { role: "user", content: "Explicit indexing fixture zebra" },
      }) + "\n"
    );
    fs.writeFileSync(
      rollout,
      JSON.stringify({
        type: "session_meta",
        timestamp: new Date().toISOString(),
        payload: { id: sessionId, cwd: "/synthetic-fixture" },
      }) + "\n"
    );
    const trace = path.join(root, "source-access.log");
    const preload = path.join(root, "observe.cjs");
    fs.writeFileSync(
      preload,
      `
    const fs = require("node:fs");
    const path = require("node:path");
    const roots = ${JSON.stringify([path.join(claude, "projects"), path.join(codex, "sessions"), path.join(codex, "archived_sessions"), path.join(codex, "session_index.jsonl")])};
    const trace = ${JSON.stringify(trace)};
    function watch(target, name) {
      const original = target[name];
      target[name] = function (file, ...args) {
        if (typeof file === "string" && roots.some(root => file === root || file.startsWith(root + path.sep))) {
          fs.appendFileSync(trace, name + " " + new Error().stack + "\\n");
        }
        return original.call(this, file, ...args);
      };
    }
    for (const name of ["readFileSync", "readFile", "openSync", "open", "createReadStream", "readdirSync", "readdir", "watch"]) watch(fs, name);
    for (const name of ["open", "readFile", "readdir"]) watch(fs.promises, name);
    const setInterval = global.setInterval;
    global.setInterval = (fn, ms, ...args) => setInterval(fn, [15000, 300000].includes(ms) ? 80 : ms, ...args);
  `
    );

    const reservation = net.createServer();
    reservation.listen(0, "127.0.0.1");
    await once(reservation, "listening");
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    let log = "";
    function start() {
      log = "";
      child = spawn(process.execPath, ["--require", preload, "server/index.js"], {
        cwd: path.resolve(__dirname, "..", ".."),
        env: {
          PATH: "/usr/bin:/bin",
          HOME: home,
          USERPROFILE: home,
          CLAUDE_HOME: claude,
          CLAUDE_CONFIG_DIR: claude,
          DASHBOARD_CODEX_HOME: codex,
          DASHBOARD_CURSOR_HOME: path.join(home, ".cursor"),
          DASHBOARD_DATA_DIR: data,
          DASHBOARD_DB_PATH: path.join(data, "fixture.sqlite"),
          DASHBOARD_PORT: String(port),
          DASHBOARD_HOST: "127.0.0.1",
          NODE_ENV: "production",
          DASHBOARD_AUTO_HISTORY_SCAN: "0",
          DASHBOARD_UPDATE_CHECK: "0",
          DASHBOARD_LIVENESS_PROBE: "0",
          CCAM_NO_AUTO_HOOKS: "1",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      closed = once(child, "close");
      child.stdout.on("data", (chunk) => {
        log += chunk;
      });
      child.stderr.on("data", (chunk) => {
        log += chunk;
      });
    }
    start();
    const url = "http://127.0.0.1:" + port;
    async function request(route, body, expected = 200) {
      const res = await fetch(url + route, {
        signal: AbortSignal.timeout(3000),
        ...(body === undefined
          ? {}
          : {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }),
      });
      assert.equal(res.status, expected, route);
      return res.json();
    }
    async function eventually(check) {
      for (let i = 0; i < 150; i++) {
        if (await check()) return;
        if (child.exitCode !== null) break;
        await delay(60);
      }
      assert.fail("Synthetic server did not reach the expected state:\n" + log);
    }
    await eventually(() => log.includes("Automatic history scanning is disabled"));
    assert.equal((await request("/api/health")).status, "ok");
    const hook = { session_id: sessionId, cwd: "/synthetic-fixture", transcript_path: main };
    await request("/api/hooks/event", { hook_type: "SessionStart", data: hook });
    await request(
      "/api/hooks/codex",
      {
        hook_type: "SessionStart",
        data: { thread_id: "codex-fixture", cwd: hook.cwd, transcript_path: rollout },
      },
      202
    );
    const stats = await request("/api/stats");
    assert(stats.total_sessions >= 1);
    assert.equal(typeof stats.total_events, "number");
    await request("/api/sessions?include_task_progress=true");
    await request("/api/sessions/" + sessionId);
    const fixtureDB = new (require("better-sqlite3"))(path.join(data, "fixture.sqlite"));
    fixtureDB
      .prepare(
        "INSERT INTO token_usage(session_id, model, input_tokens) VALUES(?, 'claude-sonnet-4-5', 100)"
      )
      .run(sessionId);
    fixtureDB.close();
    await request("/api/analytics");
    await request("/api/pricing/cost");
    await request("/api/analytics/orca");
    const unindexed = await request("/api/work-memory/index/status?sources=local&providers=claude");
    assert.equal(unindexed.groups[0].paused, null);
    assert.equal(unindexed.groups[0].indexed, 0);
    await delay(450);
    assert.equal(
      fs.existsSync(trace) ? fs.readFileSync(trace, "utf8") : "",
      "",
      "An implicit source read occurred"
    );

    const query = "?sources=local&providers=claude";
    const preview = await request("/api/work-memory/index/authorization/backfill" + query);
    await request(
      "/api/work-memory/index/backfill" + query,
      { confirm: true, receipt: preview.receipt },
      202
    );
    await eventually(async () => {
      const results = await request("/api/work-memory/search" + query + "&q=zebra");
      return results.hits.some((hit) => hit.session_id === sessionId);
    });
    assert.equal(
      fs.existsSync(trace),
      true,
      "Authorized indexing should open the synthetic source"
    );

    child.kill("SIGTERM");
    await closed;
    fs.writeFileSync(trace, "");
    fs.appendFileSync(
      main,
      JSON.stringify({
        type: "user",
        sessionId,
        uuid: "cccccccc-dddd-4eee-8fff-000000000001",
        timestamp: new Date().toISOString(),
        message: { role: "user", content: "New synthetic text that was not indexed" },
      }) + "\n"
    );

    start();
    await eventually(() => log.includes("Automatic history scanning is disabled"));
    const retained = await request("/api/work-memory/index/status" + query);
    assert.equal(retained.groups[0].paused, 0);
    assert.equal(retained.groups[0].indexed, 1);
    await delay(550);
    assert.equal(fs.readFileSync(trace, "utf8"), "", "Restart must not sweep enrolled files");
    const analysis = await request("/api/work-memory/analysis");
    assert.equal(analysis.state, "off");
    assert.equal(analysis.used, 0);
    await request("/api/hooks/event", {
      hook_type: "UserPromptSubmit",
      data: { ...hook, prompt: "Live synthetic event after the restart" },
    });
    await eventually(async () => {
      const results = await request("/api/work-memory/search" + query + "&q=was%20not%20indexed");
      return results.hits.some((hit) => hit.session_id === sessionId);
    });
  }
);
