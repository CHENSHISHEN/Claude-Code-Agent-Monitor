/**
 * @file Tests for a remote source's optional collectors: the OpenCode snapshot
 * program and its ingest, magpie's Antigravity token usage, the machine's magpie
 * gateways and the per-request usage they metered, input validation, route
 * round-trips, and how `syncSource` reports each collector on its own.
 * SSH is replaced by a stand-in binary that runs the remote command locally.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const Database = require("better-sqlite3");

// Isolate the DB and the data dir, and disable background pollers, before
// loading the server.
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-collectors-test-"));
process.env.DASHBOARD_DB_PATH = path.join(TEMP_DIR, "dashboard.db");
process.env.DASHBOARD_DATA_DIR = TEMP_DIR;
process.env.DASHBOARD_REMOTE_SYNC_MS = "0";
process.env.DASHBOARD_LIVENESS_PROBE = "0";

// The stand-in ssh comes first on PATH, like a user's own ssh build would. It
// answers the `ssh -G` probe and runs the "remote" command on this machine.
const BIN_DIR = path.join(TEMP_DIR, "bin");
const SSH_LOG = path.join(TEMP_DIR, "ssh.log");
fs.mkdirSync(BIN_DIR, { recursive: true });
fs.writeFileSync(
  path.join(BIN_DIR, "ssh"),
  `#!/bin/bash
for arg in "$@"; do [ "$arg" = "-G" ] && exit 0; done
command="\${@: -1}"
echo "$command" >> "$SSH_LOG"
if [ -n "$TEST_NO_PYTHON" ] && [[ "$command" == python3* ]]; then
  echo "python3: command not found" >&2
  exit 127
fi
eval "$command"
`,
  { mode: 0o755 }
);
process.env.PATH = `${BIN_DIR}${path.delimiter}${process.env.PATH}`;
process.env.SSH_LOG = SSH_LOG;

const { createApp, startServer } = require("../index");
const { db, stmts } = require("../db");
const remoteSync = require("../lib/remote-sync");
const { SNAPSHOT_SCRIPT, parseSnapshotOutput } = require("../lib/opencode-snapshot");
const { readOpencodeSessions } = require("../lib/opencode-ingest");
const { syncMagpieUsage } = require("../lib/magpie-usage");
const { REMOTE_GATEWAY_SCRIPT } = require("../lib/gateway-usage");

const MINUTE = 60_000;
const THREE_DAYS_AGO = Date.now() - 3 * 24 * 60 * MINUTE;
// A source names OpenCode's data directory; the store is the `opencode.db` in it.
const STORE_HOME = path.join(TEMP_DIR, "remote");
const STORE_PATH = path.join(STORE_HOME, "opencode.db");
const MAGPIE_BIN = path.join(TEMP_DIR, "remote", "magpie");
const MAGPIE_JSON = path.join(TEMP_DIR, "remote", "sessions.json");
const FOREIGN_HOME = path.join(TEMP_DIR, "foreign");
const FOREIGN_PATH = path.join(FOREIGN_HOME, "opencode.db");
const hasPython = spawnSync("python3", ["--version"], { encoding: "utf8" }).status === 0;
// The remote programs run for real here: python3 for the snapshot, a shell
// script for magpie.
const needsRemoteTools = process.platform === "win32" || !hasPython;

let server;
let BASE;

function fetchJson(urlPath, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, BASE);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: options.method || "GET",
        headers: { "Content-Type": "application/json" },
      },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
      }
    );
    req.on("error", reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

const post = (p, body) => fetchJson(p, { method: "POST", body });
const patch = (p, body) => fetchJson(p, { method: "PATCH", body });

/** A successful, empty import for every provider leg. */
async function quietImporter() {
  return {
    status: "ok",
    counters: {
      imported: 0,
      skipped: 0,
      backfilled: 0,
      errors: 0,
      sessionsSeen: 0,
      excluded: 0,
      excludedSubagentFiles: 0,
      excludedIds: [],
    },
    ids: [],
    preExisting: new Set(),
  };
}

/** A paused source row; the collectors are set only when given. */
function insertSource({ opencodeHome = null, magpieBin = null, gateways = null } = {}) {
  const id = `src_collectors_${Math.random().toString(16).slice(2)}`;
  stmts.insertRemoteSource.run(id, "mybox", "mybox", null, null, null, null, null, null, null, 0);
  stmts.updateRemoteSourceCollectors.run(opencodeHome, magpieBin, gateways, id);
  return stmts.getRemoteSource.get(id);
}

const gatewayRows = (source, port = null) =>
  db
    .prepare(
      "SELECT at, agent, model, input_tokens, output_tokens, provider FROM gateway_usage WHERE source = ? AND (? IS NULL OR port = ?) ORDER BY at"
    )
    .all(source, port, port);

/** An OpenCode store in the layout of a recent version, plus a credentials table. */
function buildOpencodeStore() {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  const store = new Database(STORE_PATH);
  store.exec(`
    CREATE TABLE session (id TEXT PRIMARY KEY, parent_id TEXT, directory TEXT, title TEXT,
      version TEXT, cost REAL, time_created INTEGER, time_updated INTEGER, time_archived INTEGER);
    CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER,
      time_updated INTEGER, data TEXT);
    CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT,
      time_created INTEGER, time_updated INTEGER, data TEXT);
    CREATE TABLE credential (id TEXT PRIMARY KEY, access_token TEXT);
  `);
  store.prepare("INSERT INTO credential VALUES ('cred_1', 'SECRET-TOKEN')").run();
  const session = store.prepare("INSERT INTO session VALUES (?, ?, ?, ?, '1.19.6', 0, ?, ?, ?)");
  const message = store.prepare("INSERT INTO message VALUES (?, ?, ?, ?, ?)");
  const part = store.prepare("INSERT INTO part VALUES (?, ?, ?, ?, ?, ?)");
  const recent = Date.now() - MINUTE;
  session.run("ses_active", null, "/srv/app", "Fix login bug", recent - 4 * MINUTE, recent, null);
  session.run(
    "ses_archived",
    null,
    "/srv/other",
    null,
    THREE_DAYS_AGO,
    THREE_DAYS_AGO + MINUTE,
    THREE_DAYS_AGO + 2 * MINUTE
  );
  message.run(
    "msg_1",
    "ses_active",
    recent - 3000,
    recent - 3000,
    JSON.stringify({ role: "user", time: { created: recent - 3000 }, system: "SECRET-SYSTEM" })
  );
  message.run(
    "msg_2",
    "ses_active",
    recent - 2000,
    recent - 1000,
    JSON.stringify({
      role: "assistant",
      modelID: "anthropic/claude-sonnet-4-5",
      providerID: "magpie",
      time: { created: recent - 2000, completed: recent - 1000 },
      cost: 0.01,
      tokens: {
        total: 1285,
        input: 1000,
        output: 50,
        reasoning: 25,
        cache: { read: 200, write: 10 },
      },
    })
  );
  message.run(
    "msg_3",
    "ses_archived",
    THREE_DAYS_AGO + 1000,
    THREE_DAYS_AGO + 1000,
    JSON.stringify({ role: "user", time: { created: THREE_DAYS_AGO + 1000 } })
  );
  message.run(
    "msg_4",
    "ses_archived",
    THREE_DAYS_AGO + 2000,
    THREE_DAYS_AGO + 3000,
    JSON.stringify({
      role: "assistant",
      modelID: "vendor/model-b",
      tokens: { input: 5, output: 1, reasoning: 0, cache: { read: 0, write: 0 } },
    })
  );
  part.run(
    "prt_1",
    "msg_1",
    "ses_active",
    recent - 3000,
    recent - 3000,
    JSON.stringify({ type: "text", text: "Why does login fail?" })
  );
  part.run(
    "prt_2",
    "msg_2",
    "ses_active",
    recent - 2000,
    recent - 2000,
    JSON.stringify({ type: "text", text: "SECRET-ASSISTANT-REPLY" })
  );
  part.run(
    "prt_3",
    "msg_2",
    "ses_active",
    recent - 2000,
    recent - 1500,
    JSON.stringify({ type: "reasoning", text: "SECRET-REASONING" })
  );
  part.run(
    "prt_4",
    "msg_2",
    "ses_active",
    recent - 2000,
    recent - 1000,
    JSON.stringify({
      type: "tool",
      callID: "call_1",
      tool: "bash",
      state: {
        status: "completed",
        input: { command: "SECRET-COMMAND" },
        output: "SECRET-OUTPUT",
        title: "Ran tests",
        metadata: {},
        time: { start: recent - 2000, end: recent - 1000 },
      },
    })
  );
  part.run(
    "prt_5",
    "msg_3",
    "ses_archived",
    THREE_DAYS_AGO + 1000,
    THREE_DAYS_AGO + 1000,
    JSON.stringify({ type: "text", text: "Second prompt" })
  );
  store.close();
}

/** Run a statement against the remote store, as OpenCode writing to it would. */
function editStore(sql, ...params) {
  const store = new Database(STORE_PATH);
  try {
    store.prepare(sql).run(...params);
  } finally {
    store.close();
  }
}

/** Move every timestamp of a session, to make it look older or fresh again. */
function ageSession(sessionId, updatedMs) {
  const store = new Database(STORE_PATH);
  try {
    for (const table of ["session", "message", "part"]) {
      const where = table === "session" ? "id = ?" : "session_id = ?";
      store
        .prepare(`UPDATE ${table} SET time_updated = ? WHERE ${where}`)
        .run(updatedMs, sessionId);
    }
    for (const row of store
      .prepare("SELECT id, data FROM message WHERE session_id = ?")
      .all(sessionId)) {
      const data = JSON.parse(row.data);
      if (data.time) data.time = { created: updatedMs - 2000, completed: updatedMs - 1000 };
      store.prepare("UPDATE message SET data = ? WHERE id = ?").run(JSON.stringify(data), row.id);
    }
    for (const row of store
      .prepare("SELECT id, data FROM part WHERE session_id = ?")
      .all(sessionId)) {
      const data = JSON.parse(row.data);
      if (data.state?.time) data.state.time = { start: updatedMs - 2000, end: updatedMs - 1000 };
      store.prepare("UPDATE part SET data = ? WHERE id = ?").run(JSON.stringify(data), row.id);
    }
  } finally {
    store.close();
  }
}

function buildForeignStore() {
  fs.mkdirSync(FOREIGN_HOME, { recursive: true });
  const foreign = new Database(FOREIGN_PATH);
  foreign.exec("CREATE TABLE IF NOT EXISTS unrelated (id TEXT)");
  foreign.close();
}

const MAGPIE_SESSIONS = [
  {
    agent: "agy",
    id: "agy-two-models",
    cwd: "/w",
    title: "t",
    models: [
      {
        model: "gemini-4-hydrogen",
        input: 368183,
        output: 61669,
        cache_read: 6014788,
        cache_write: 0,
        cost: 1.46,
        priced: true,
      },
      {
        model: "vendor/other",
        input: 10,
        output: 2,
        cache_read: 0,
        cache_write: 0,
        cost: 0,
        priced: true,
      },
    ],
    input: 368193,
    output: 61671,
    cache_read: 6014788,
    cache_write: 0,
    cost: 1.46,
    unpriced: 0,
  },
  {
    agent: "agy",
    id: "agy-unpriced",
    models: [],
    input: 90743,
    output: 10673,
    cache_read: 871287,
    cache_write: 0,
    cost: 0,
    unpriced: 1,
  },
  {
    agent: "agy",
    id: "agy-empty",
    models: [],
    input: 0,
    output: 0,
    cache_read: 0,
    cache_write: 0,
    cost: 0,
    unpriced: 0,
  },
  {
    agent: "agy",
    id: "agy-foreign",
    models: [
      { model: "x", input: 1, output: 1, cache_read: 0, cache_write: 0, cost: 0, priced: true },
    ],
    input: 1,
    output: 1,
    cache_read: 0,
    cache_write: 0,
    cost: 0,
    unpriced: 0,
  },
  // A Codex session that happens to share an Antigravity session's id.
  {
    agent: "codex",
    id: "agy-two-models",
    models: [
      { model: "y", input: 999, output: 999, cache_read: 0, cache_write: 0, cost: 0, priced: true },
    ],
    input: 999,
    output: 999,
    cache_read: 0,
    cache_write: 0,
    cost: 0,
    unpriced: 0,
  },
];

/** magpie sessions of this source (three) and of someone else's (one). */
function insertAgySessions(sourceId) {
  const at = new Date(THREE_DAYS_AGO).toISOString();
  const rows = [
    ["agy-two-models", sourceId],
    ["agy-unpriced", sourceId],
    ["agy-empty", sourceId],
    ["agy-foreign", "src_someone_else"],
  ];
  for (const [id, owner] of rows) {
    stmts.insertAgySession.run(id, `AGY ${id}`, "completed", "/w", null, owner, at, at, "{}", null);
  }
}

/** Token usage rows of a session as `[model, input, output, cache_read, cache_write]`. */
function usageOf(sessionId) {
  return db
    .prepare(
      "SELECT model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens FROM token_usage WHERE session_id = ? ORDER BY model"
    )
    .all(sessionId)
    .map((row) => [
      row.model,
      row.input_tokens,
      row.output_tokens,
      row.cache_read_tokens,
      row.cache_write_tokens,
    ]);
}

/** `[event_type, tool_name, summary, status]` per event of a session, oldest first. */
const eventsOf = (sessionId) =>
  db
    .prepare(
      "SELECT event_type, tool_name, summary, json_extract(data, '$.status') AS status FROM events WHERE session_id = ? ORDER BY id"
    )
    .all(sessionId)
    .map((row) => [row.event_type, row.tool_name, row.summary, row.status]);

const eventCount = (sessionId) =>
  db.prepare("SELECT COUNT(*) AS c FROM events WHERE session_id = ?").get(sessionId).c;

/** Run the snapshot program the way the remote shell does. */
function runSnapshot(home = STORE_HOME, seen = "") {
  const run = spawnSync("python3", ["-", home, seen], {
    input: SNAPSHOT_SCRIPT,
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: run.status, stdout: run.stdout, stderr: String(run.stderr || "") };
}

/** Commands the stand-in ssh was asked to run, one per line. */
const sshCommands = () =>
  fs.existsSync(SSH_LOG) ? fs.readFileSync(SSH_LOG, "utf8").split("\n").filter(Boolean) : [];

before(async () => {
  const app = createApp();
  server = await startServer(app, 0);
  BASE = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  if (server) server.close();
  if (db) db.close();
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

describe("collectors: validation", () => {
  it("accepts both collectors and clears them with null", () => {
    const v = remoteSync.validateSourceInput({
      label: "x",
      host: "mybox",
      remote_opencode_home: "~/.local/share/opencode",
      remote_magpie_bin: "/opt/bin/magpie",
    });
    assert.equal(v.remoteOpencodeHome, "~/.local/share/opencode");
    assert.equal(v.remoteMagpieBin, "/opt/bin/magpie");
    const cleared = remoteSync.validateSourceInput(
      { label: "x", host: "mybox", remote_opencode_home: null, remote_magpie_bin: null },
      true
    );
    assert.equal(cleared.remoteOpencodeHome, null);
    assert.equal(cleared.remoteMagpieBin, null);
  });

  it("leaves both unset when a partial update omits them", () => {
    const v = remoteSync.validateSourceInput({ label: "x", host: "mybox" }, true);
    assert.equal(Object.hasOwn(v, "remoteOpencodeHome"), false);
    assert.equal(Object.hasOwn(v, "remoteMagpieBin"), false);
    assert.equal(Object.hasOwn(v, "remoteMagpieGateways"), false);
  });

  it("names gateways by loopback ports, and rejects anything else", () => {
    const v = remoteSync.validateSourceInput({
      label: "x",
      host: "mybox",
      remote_magpie_gateways: "3426, 3425 ,3426",
    });
    assert.equal(v.remoteMagpieGateways, "3425,3426");
    // Cleared by null, by a blank value, and by `0`.
    for (const value of [null, "", "0"]) {
      const cleared = remoteSync.validateSourceInput(
        { label: "x", host: "mybox", remote_magpie_gateways: value },
        true
      );
      assert.equal(cleared.remoteMagpieGateways, null, String(value));
    }
    for (const value of ["abc", "3425,abc", "0,3425", "65536", "70000", "-1", "localhost:3425"]) {
      assert.throws(
        () =>
          remoteSync.validateSourceInput({
            label: "x",
            host: "mybox",
            remote_magpie_gateways: value,
          }),
        (err) => err.code === "INVALID_REMOTE_MAGPIE_GATEWAYS",
        value
      );
    }
  });

  for (const field of ["remote_opencode_home", "remote_magpie_bin"]) {
    for (const [name, value] of [
      ["relative", "rel/path"],
      ["parent-traversing", "~/../etc"],
    ]) {
      it(`rejects a ${name} ${field}`, () => {
        assert.throws(
          () => remoteSync.validateSourceInput({ label: "x", host: "mybox", [field]: value }),
          (err) => err.code === "INVALID_REMOTE_HOME"
        );
      });
    }
  }
});

describe("collectors: routes", () => {
  it("stores, returns, edits and clears the collectors", async () => {
    // Created paused: an enabled source syncs over SSH at once.
    const created = await post("/api/remote-sources", {
      label: "mybox",
      host: "mybox",
      remote_opencode_home: "~/.local/share/opencode",
      remote_magpie_bin: "~/.local/bin/magpie",
      remote_magpie_gateways: "3426, 3425",
      enabled: false,
    });
    assert.equal(created.status, 201);
    const source = created.body.source;
    assert.equal(source.remote_opencode_home, "~/.local/share/opencode");
    assert.equal(source.remote_magpie_bin, "~/.local/bin/magpie");
    assert.equal(source.remote_magpie_gateways, "3425,3426");
    assert.equal(source.opencode_status, null);

    const stage = remoteSync.opencodeStageDir(source.id);
    fs.mkdirSync(stage, { recursive: true });
    fs.writeFileSync(path.join(stage, "opencode.db"), "stale");

    // Editing one collector leaves the other alone.
    const edited = await patch(`/api/remote-sources/${source.id}`, {
      remote_magpie_bin: "/opt/bin/magpie",
    });
    assert.equal(edited.body.source.remote_magpie_bin, "/opt/bin/magpie");
    assert.equal(edited.body.source.remote_opencode_home, "~/.local/share/opencode");
    assert.equal(edited.body.source.remote_magpie_gateways, "3425,3426");
    assert.equal(fs.existsSync(stage), true);

    const cleared = await patch(`/api/remote-sources/${source.id}`, {
      remote_opencode_home: null,
    });
    assert.equal(cleared.body.source.remote_opencode_home, null);
    assert.equal(cleared.body.source.remote_magpie_bin, "/opt/bin/magpie");
    assert.equal(cleared.body.source.remote_magpie_gateways, "3425,3426");
    assert.equal(fs.existsSync(stage), false);
    // Not collected any more: its leftover sessions may now go stale.
    assert.equal(cleared.body.source.opencode_status, "unavailable");
  });

  it("drops the copy of a gateway that is no longer named, and of a deleted source", async () => {
    const seeded = insertSource({ gateways: "3425,3426" });
    const now = Date.now();
    for (const [port, agent] of [
      [3425, "claude"],
      [3426, "codex"],
    ]) {
      stmts.insertGatewayUsage.run(
        seeded.id,
        port,
        now,
        agent,
        "m",
        1,
        1,
        0,
        0,
        agent,
        0,
        200,
        null,
        null
      );
      stmts.setGatewaySyncResult.run(seeded.id, port, now, now, 1);
    }

    const edited = await patch(`/api/remote-sources/${seeded.id}`, {
      remote_magpie_gateways: "3425",
    });
    assert.equal(edited.body.source.remote_magpie_gateways, "3425");
    assert.deepEqual(
      gatewayRows(seeded.id).map((row) => row.agent),
      ["claude"]
    );
    assert.deepEqual(
      stmts.listGatewaySyncStates.all(seeded.id).map((state) => state.port),
      [3425]
    );
    // Named again: read from scratch, not from a leftover state.
    const again = await patch(`/api/remote-sources/${seeded.id}`, {
      remote_magpie_gateways: "3425,3426",
    });
    assert.equal(again.body.source.remote_magpie_gateways, "3425,3426");
    assert.equal(gatewayRows(seeded.id, 3426).length, 0);
    assert.deepEqual(
      stmts.listGatewaySyncStates.all(seeded.id).map((state) => state.port),
      [3425]
    );

    const removed = await fetchJson(`/api/remote-sources/${seeded.id}`, { method: "DELETE" });
    assert.equal(removed.status, 200);
    assert.equal(gatewayRows(seeded.id).length, 0);
    assert.equal(stmts.listGatewaySyncStates.all(seeded.id).length, 0);
  });

  it("rejects gateways that are not loopback ports with a structured error", async () => {
    const res = await post("/api/remote-sources", {
      label: "mybox",
      host: "mybox",
      remote_magpie_gateways: "3425,gw.example",
      enabled: false,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_REMOTE_MAGPIE_GATEWAYS");
  });

  it("rejects an invalid collector path with a structured error", async () => {
    const res = await post("/api/remote-sources", {
      label: "mybox",
      host: "mybox",
      remote_magpie_bin: "rel/magpie",
      enabled: false,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_REMOTE_HOME");
  });
});

describe("collectors: snapshot program", { skip: needsRemoteTools }, () => {
  before(() => {
    if (fs.existsSync(STORE_PATH)) fs.rmSync(STORE_PATH);
    buildOpencodeStore();
  });

  it("sends only what the dashboard needs, behind a signature line", () => {
    const run = runSnapshot();
    assert.equal(run.status, 0, run.stderr);
    const snapshot = parseSnapshotOutput(run.stdout);
    assert.ok(snapshot, "output parses as a snapshot");
    assert.ok(snapshot.signature.length > 0);

    const staged = path.join(TEMP_DIR, "inspect.db");
    fs.writeFileSync(staged, snapshot.bytes);
    const store = new Database(staged, { readonly: true });
    try {
      const tables = store.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      assert.deepEqual(tables.map((row) => row.name).sort(), ["message", "part", "session"]);
      assert.equal(store.prepare("SELECT COUNT(*) AS c FROM session").get().c, 2);
      // The user's two prompts and one tool call: no assistant text, no reasoning.
      const parts = store
        .prepare("SELECT data FROM part ORDER BY id")
        .all()
        .map((row) => JSON.parse(row.data));
      assert.deepEqual(
        parts.map((part) => part.type),
        ["text", "tool", "text"]
      );
      assert.deepEqual(parts[0], { type: "text", text: "Why does login fail?" });
      assert.equal(typeof parts[1].state.time.start, "number");
      assert.equal(parts[1].state.input, undefined);
      assert.equal(parts[1].state.output, undefined);
      assert.deepEqual(Object.keys(parts[1]).sort(), ["callID", "state", "tool", "type"]);
      const assistant = JSON.parse(
        store.prepare("SELECT data FROM message WHERE id = 'msg_2'").get().data
      );
      assert.deepEqual(Object.keys(assistant).sort(), ["modelID", "role", "time", "tokens"]);
      assert.equal(assistant.tokens.input, 1000);
      const user = JSON.parse(
        store.prepare("SELECT data FROM message WHERE id = 'msg_1'").get().data
      );
      assert.deepEqual(Object.keys(user).sort(), ["role", "time"]);
    } finally {
      store.close();
    }
    assert.equal(run.stdout.includes("SECRET-"), false, "nothing marked secret leaves the store");
  });

  it("prints nothing for a store it already described", () => {
    const first = runSnapshot();
    const again = runSnapshot(STORE_HOME, parseSnapshotOutput(first.stdout).signature);
    assert.equal(again.status, 0);
    assert.equal(again.stdout.length, 0);
  });

  it("describes the store again once it changed", () => {
    const first = parseSnapshotOutput(runSnapshot().stdout);
    editStore(
      "INSERT INTO message VALUES ('msg_9', 'ses_active', 1, 1, ?)",
      JSON.stringify({ role: "user", time: { created: 1 } })
    );
    const next = parseSnapshotOutput(runSnapshot(STORE_HOME, first.signature).stdout);
    assert.ok(next);
    assert.notEqual(next.signature, first.signature);
    editStore("DELETE FROM message WHERE id = 'msg_9'");
  });

  it("exits with 3 for a missing store and names a foreign database", () => {
    // No OpenCode data directory, and a directory whose opencode.db is not one.
    for (const home of [path.join(TEMP_DIR, "nowhere"), TEMP_DIR]) {
      const missing = spawnSync("python3", ["-", home, ""], { input: SNAPSHOT_SCRIPT });
      assert.equal(missing.status, 3, home);
    }

    buildForeignStore();
    const run = spawnSync("python3", ["-", FOREIGN_HOME, ""], {
      input: SNAPSHOT_SCRIPT,
      encoding: "utf8",
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /no session table/);
  });

  it("refuses output that is not a snapshot", () => {
    assert.equal(parseSnapshotOutput(Buffer.from("garbage\nSQLite format 3\0rest")), null);
    assert.equal(parseSnapshotOutput(Buffer.from("123:45|-|6:7\nnot a database")), null);
    assert.equal(parseSnapshotOutput(Buffer.alloc(0)), null);
  });
});

describe("collectors: reading a snapshot", () => {
  it("maps sessions, usage, prompts and tool calls", () => {
    const store = new Database(":memory:");
    store.exec(`
      CREATE TABLE session (id TEXT PRIMARY KEY, parent_id TEXT, directory TEXT, title TEXT,
        time_created INTEGER, time_updated INTEGER, time_archived INTEGER);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER,
        time_updated INTEGER, data TEXT);
      CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT,
        time_created INTEGER, time_updated INTEGER, data TEXT);
    `);
    const now = Date.now();
    store.exec(`
      INSERT INTO session VALUES ('ses_a', NULL, '/srv/app', 'Fix login bug', ${now - 60000}, ${now - 60000}, NULL);
      INSERT INTO session VALUES ('ses_b', 'ses_a', '/srv/app', NULL, ${now - 60000}, ${now - 3600000}, ${now});
      INSERT INTO session VALUES ('ses_c', NULL, '/srv/app', NULL, ${now - 60000}, ${now - 60000}, NULL);
      INSERT INTO message VALUES ('m1', 'ses_a', 1, 1, '{"role":"user","time":{"created":1000}}');
      INSERT INTO message VALUES ('m2', 'ses_a', 2, 2, '{"role":"assistant","modelID":"model-a","tokens":{"input":100,"output":10,"reasoning":5,"cache":{"read":7,"write":3}}}');
      INSERT INTO message VALUES ('m3', 'ses_a', 3, 3, '{"role":"assistant","modelID":"model-b","tokens":{"input":1,"output":2,"reasoning":0,"cache":{"read":0,"write":0}}}');
      INSERT INTO message VALUES ('m4', 'ses_b', 4, 4, '{"role":"user","time":{"created":4000}}');
      INSERT INTO message VALUES ('m5', 'ses_c', 5, 5, '{"role":"user","time":{"created":5000}}');
      INSERT INTO part VALUES ('p1', 'm1', 'ses_a', 1, 1, '{"type":"text","text":"  Why does login fail? "}');
      INSERT INTO part VALUES ('p2', 'm2', 'ses_a', 2, 2, '{"type":"text","text":"assistant text"}');
      INSERT INTO part VALUES ('p3', 'm2', 'ses_a', 2, 2, '{"type":"tool","callID":"c1","tool":"bash","state":{"status":"error","error":"boom","time":{"start":2000,"end":2500}}}');
      INSERT INTO part VALUES ('p4', 'm4', 'ses_b', 4, 4, '{"type":"text","text":"Child prompt"}');
      INSERT INTO part VALUES ('p5', 'm5', 'ses_c', 5, 5, '{"type":"text","text":"   "}');
    `);
    const byId = new Map(
      readOpencodeSessions(store, { now }).map((session) => [session.id, session])
    );

    const a = byId.get("ses_a");
    assert.equal(a.name, "Fix login bug");
    assert.equal(a.status, "active");
    assert.equal(a.endedAt, null);
    assert.equal(a.cwd, "/srv/app");
    // The newest assistant message names the current model.
    assert.equal(a.model, "model-b");
    assert.deepEqual(
      [...a.usage].map(([model, usage]) => [model, usage]),
      [
        ["model-a", { input: 100, output: 15, cacheRead: 7, cacheWrite: 3 }],
        ["model-b", { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 }],
      ]
    );
    // Only the user's own text: the assistant text of the same session stays out.
    assert.deepEqual(
      a.prompts.map((prompt) => prompt.text),
      ["Why does login fail?"]
    );
    assert.equal(a.preview, "Why does login fail?");
    assert.equal(a.task, "Why does login fail?");
    assert.deepEqual(
      a.tools.map((tool) => [tool.callId, tool.tool, tool.status, tool.summary, tool.error]),
      [["c1", "bash", "error", "bash", "boom"]]
    );
    assert.equal(a.tools[0].at, new Date(2000).toISOString());

    // Quiet for an hour and archived: closed, titled by its first prompt.
    const b = byId.get("ses_b");
    assert.equal(b.name, "Child prompt");
    assert.equal(b.status, "completed");
    assert.equal(b.endedAt, new Date(now - 3600000).toISOString());
    assert.equal(b.model, "unknown");
    assert.equal(b.parentId, "ses_a");

    // No usable prompt: falls back to naming the session after its id.
    const c = byId.get("ses_c");
    assert.equal(c.name, "OpenCode · ses_c");
    assert.equal(c.prompts.length, 0);
    store.close();
  });
});

describe("collectors: syncSource", { skip: needsRemoteTools }, () => {
  let source;

  before(() => {
    if (fs.existsSync(STORE_PATH)) fs.rmSync(STORE_PATH);
    fs.writeFileSync(
      MAGPIE_BIN,
      `#!/bin/bash
if [ -n "$TEST_MAGPIE_FAILS" ]; then echo "magpie: gateway unreachable" >&2; exit 2; fi
cat "$TEST_MAGPIE_JSON"
`,
      { mode: 0o755 }
    );
    fs.writeFileSync(MAGPIE_JSON, JSON.stringify(MAGPIE_SESSIONS));
    process.env.TEST_MAGPIE_JSON = MAGPIE_JSON;
    buildOpencodeStore();
    buildForeignStore();
    source = insertSource({ opencodeHome: STORE_HOME, magpieBin: MAGPIE_BIN });
    insertAgySessions(source.id);
  });

  it("imports OpenCode sessions and stamps Antigravity usage", async () => {
    const broadcasts = [];
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
      broadcast: (type, payload) => broadcasts.push({ type, payload }),
    });

    const row = stmts.getRemoteSource.get(source.id);
    assert.equal(row.status, "ok");
    assert.equal(row.opencode_status, "ok");
    const opencode = result.providers.opencode;
    assert.equal(opencode.status, "ok");
    assert.equal(opencode.imported, 2);
    assert.equal(opencode.sessions_tagged, 2);
    // Reported next to the counters, where the UI and API docs read it — magpie
    // is a collector, not a provider.
    assert.deepEqual(result.magpie, { status: "ok", sessions_updated: 2 });
    assert.equal(result.providers.magpie, undefined);

    const session = stmts.getSession.get("ses_active");
    assert.equal(session.provider, "opencode");
    assert.equal(session.source, source.id);
    assert.equal(session.name, "Fix login bug");
    assert.equal(session.status, "active");
    assert.equal(session.model, "anthropic/claude-sonnet-4-5");
    assert.equal(session.card_prompt_preview, "Why does login fail?");
    const agent = stmts.getAgent.get("opencode:ses_active");
    assert.equal(agent.type, "main");
    assert.equal(agent.status, "working");
    // Reasoning tokens are kept with output.
    assert.deepEqual(usageOf("ses_active"), [["anthropic/claude-sonnet-4-5", 1000, 75, 200, 10]]);
    assert.deepEqual(eventsOf("ses_active"), [
      ["opencode_user_message", null, "Why does login fail?", null],
      ["opencode_tool_call", "bash", "Ran tests", "completed"],
    ]);
    assert.equal(stmts.getSession.get("ses_archived").status, "completed");

    assert.deepEqual(usageOf("agy-two-models"), [
      ["gemini-4-hydrogen", 368183, 61669, 6014788, 0],
      ["vendor/other", 10, 2, 0, 0],
    ]);
    assert.deepEqual(usageOf("agy-unpriced"), [["unknown", 90743, 10673, 871287, 0]]);
    assert.deepEqual(usageOf("agy-empty"), []);
    assert.deepEqual(usageOf("agy-foreign"), []);

    assert.equal(broadcasts.filter((event) => event.type === "session_created").length, 2);
    assert.equal(row.last_sync_counts, JSON.stringify(result));
    const commands = sshCommands().slice(-2);
    assert.match(commands[0], /^python3 - /);
    // Unbounded: left to itself the command lists its newest 20 sessions.
    assert.match(commands[1], /sessions --json --limit 5000$/);
    assert.equal(
      fs.existsSync(path.join(remoteSync.opencodeStageDir(source.id), "opencode.db")),
      true
    );
  });

  it("re-reads an unchanged store without touching its sessions", async () => {
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
    });
    const opencode = result.providers.opencode;
    assert.equal(opencode.imported, 0);
    assert.equal(opencode.skipped, 2);
    // Still two of this source's sessions, though this sync wrote neither.
    assert.equal(opencode.sessions_tagged, 2);
    assert.equal(eventCount("ses_active"), 2);
  });

  it("adds new events in place and updates a finished tool call", async () => {
    const now = Date.now();
    editStore(
      "INSERT INTO message VALUES ('msg_5', 'ses_active', ?, ?, ?)",
      now - 500,
      now - 500,
      JSON.stringify({ role: "user", time: { created: now - 500 } })
    );
    editStore(
      "INSERT INTO part VALUES ('prt_6', 'msg_5', 'ses_active', ?, ?, ?)",
      now - 500,
      now - 500,
      JSON.stringify({ type: "text", text: "Follow-up prompt" })
    );
    editStore(
      "INSERT INTO part VALUES ('prt_7', 'msg_2', 'ses_active', ?, ?, ?)",
      now - 400,
      now - 400,
      JSON.stringify({
        type: "tool",
        callID: "call_2",
        tool: "edit",
        state: { status: "pending", input: { filePath: "app.ts" }, raw: "{}" },
      })
    );
    editStore("UPDATE session SET time_updated = ? WHERE id = 'ses_active'", now - 400);
    await remoteSync.syncSource({ db, stmts }, source, { importProvider: quietImporter });

    let events = eventsOf("ses_active");
    assert.deepEqual(events, [
      ["opencode_user_message", null, "Why does login fail?", null],
      ["opencode_tool_call", "bash", "Ran tests", "completed"],
      ["opencode_user_message", null, "Follow-up prompt", null],
      ["opencode_tool_call", "edit", "edit", "pending"],
    ]);
    const pendingId = db
      .prepare("SELECT id FROM events WHERE session_id = 'ses_active' ORDER BY id DESC LIMIT 1")
      .get().id;

    editStore(
      "UPDATE part SET time_updated = ?, data = ? WHERE id = 'prt_7'",
      now - 300,
      JSON.stringify({
        type: "tool",
        callID: "call_2",
        tool: "edit",
        state: {
          status: "completed",
          title: "Edited app.ts",
          time: { start: now - 400, end: now - 300 },
        },
      })
    );
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
    });
    assert.equal(result.providers.opencode.imported, 0);
    assert.equal(result.providers.opencode.sessions_tagged, 2);

    events = eventsOf("ses_active");
    assert.equal(events.length, 4);
    assert.deepEqual(events[3], ["opencode_tool_call", "edit", "Edited app.ts", "completed"]);
    assert.equal(eventCount("ses_active"), 4);
    const finished = db
      .prepare("SELECT id FROM events WHERE session_id = 'ses_active' ORDER BY id DESC LIMIT 1")
      .get().id;
    assert.equal(finished, pendingId, "the same row, not a duplicate");
    assert.equal(
      stmts.getSession.get("ses_active").card_prompt_preview,
      "Why does login fail?\nFollow-up prompt"
    );
  });

  it("closes a session that went quiet and reopens it when it resumes", async () => {
    const quiet = Date.now() - 20 * MINUTE;
    ageSession("ses_active", quiet);
    await remoteSync.syncSource({ db, stmts }, source, { importProvider: quietImporter });

    let session = stmts.getSession.get("ses_active");
    assert.equal(session.status, "completed");
    assert.equal(session.ended_at, new Date(quiet).toISOString());
    assert.equal(stmts.getAgent.get("opencode:ses_active").status, "completed");

    const fresh = Date.now() - MINUTE;
    ageSession("ses_active", fresh);
    await remoteSync.syncSource({ db, stmts }, source, { importProvider: quietImporter });

    session = stmts.getSession.get("ses_active");
    assert.equal(session.status, "active");
    assert.equal(session.ended_at, null);
    const agent = stmts.getAgent.get("opencode:ses_active");
    assert.equal(agent.status, "working");
    assert.equal(agent.ended_at, null);
  });

  it("adopts a session it had orphaned and leaves another source's alone", async () => {
    db.prepare("UPDATE sessions SET source = 'local' WHERE id = 'ses_active'").run();
    // Pretend another source already owns one of the ids: rebuild it as theirs.
    db.prepare("DELETE FROM sessions WHERE id = 'ses_archived'").run();
    stmts.insertOpencodeSession.run(
      "ses_archived",
      "theirs",
      "completed",
      "/theirs",
      "m",
      "src_someone_else",
      "2026-01-01T00:00:00.000Z",
      "2026-01-01T00:00:00.000Z",
      "{}",
      null
    );
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
    });

    const excluded = result.providers.opencode;
    assert.equal(excluded.sessions_excluded, 1);
    assert.deepEqual(excluded.excluded_ids, ["ses_archived"]);
    const theirs = stmts.getSession.get("ses_archived");
    assert.equal(theirs.source, "src_someone_else");
    assert.equal(theirs.name, "theirs");
    assert.equal(stmts.getSession.get("ses_active").source, source.id);
  });

  it("reports a collector that cannot run without touching the providers", async () => {
    for (const [name, home, expected, detail] of [
      ["missing store", path.join(TEMP_DIR, "nowhere"), "unavailable", /missing/],
      ["foreign database", FOREIGN_HOME, "error", /no session table/],
    ]) {
      const broken = insertSource({ opencodeHome: home });
      const result = await remoteSync.syncSource({ db, stmts }, broken, {
        importProvider: quietImporter,
      });
      const row = stmts.getRemoteSource.get(broken.id);
      assert.equal(row.status, "ok");
      assert.equal(row.claude_status, "ok");
      assert.equal(row.opencode_status, expected, name);
      assert.equal(result.providers.opencode.status, expected, name);
      assert.match(result.providers.opencode.error, detail);
    }

    process.env.TEST_NO_PYTHON = "1";
    try {
      const noPython = insertSource({ opencodeHome: STORE_HOME });
      const result = await remoteSync.syncSource({ db, stmts }, noPython, {
        importProvider: quietImporter,
      });
      assert.equal(result.providers.opencode.status, "unavailable");
      assert.match(result.providers.opencode.error, /python3 is not installed/);
    } finally {
      delete process.env.TEST_NO_PYTHON;
    }
  });

  it("keeps Antigravity's status when magpie fails", async () => {
    process.env.TEST_MAGPIE_FAILS = "1";
    try {
      const result = await remoteSync.syncSource({ db, stmts }, source, {
        importProvider: quietImporter,
      });
      assert.equal(result.providers.agy.status, "ok");
      assert.equal(result.magpie.status, "error");
      assert.equal(result.magpie.error, "magpie failed (exit 2): magpie: gateway unreachable");
      assert.equal(stmts.getRemoteSource.get(source.id).agy_status, "ok");
    } finally {
      delete process.env.TEST_MAGPIE_FAILS;
    }
  });

  it("runs no remote program when neither collector is set", async () => {
    const before = sshCommands().length;
    const plain = insertSource();
    const result = await remoteSync.syncSource({ db, stmts }, plain, {
      importProvider: quietImporter,
    });
    assert.equal(sshCommands().length, before);
    assert.equal(result.providers.opencode, undefined);
    assert.equal(result.magpie, undefined);
    assert.equal(result.magpie_gateways, undefined);
    assert.equal(stmts.getRemoteSource.get(plain.id).opencode_status, null);
  });
});

describe("collectors: gateways", { skip: needsRemoteTools }, () => {
  // What a source's gateway answers, with the account fields it really sends.
  const METERED = [
    {
      t: "2026-10-01T10:00:00.123456+08:00",
      agent: "claude",
      model: "glm-5.4",
      in: 100,
      out: 10,
      cache_read: 1000,
      cache_write: 0,
      cost: 0.5,
      status: 200,
      session: "s-1",
      kind: "main",
      host: "127.0.0.1",
      providerKeyId: "key_1",
      accounts: ["a@example.test"],
    },
    {
      t: "2026-10-01T11:00:00Z",
      agent: "codex",
      model: "gpt-x",
      in: 200,
      out: 20,
      cache_read: 0,
      cache_write: 50,
      cost: 0.25,
      status: 200,
      native_session: "s-2",
    },
    { t: "2026-10-01T12:00:00Z", agent: "agy", model: "gemini-x", in: 99999, out: 999, cost: 9 },
    { t: "unreadable", agent: "codex", model: "gpt-x", in: 5, out: 5 },
  ];
  let meter;
  let port;
  // A loopback port nothing listens on.
  let closedPort;
  const asked = [];

  before(async () => {
    const spare = http.createServer();
    await new Promise((resolve) => spare.listen(0, "127.0.0.1", resolve));
    closedPort = spare.address().port;
    await new Promise((resolve) => spare.close(resolve));
    meter = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      asked.push(url.pathname + url.search);
      const period = url.searchParams.get("period");
      const offset = Number(url.searchParams.get("offset")) || 0;
      const limit = Number(url.searchParams.get("limit")) || 500;
      const rows = period === "today" ? METERED.slice(0, 1) : METERED;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ rows: rows.slice(offset, offset + limit), total: rows.length }));
    });
    await new Promise((resolve) => meter.listen(0, "127.0.0.1", resolve));
    port = meter.address().port;
  });

  after(async () => {
    await new Promise((resolve) => meter.close(resolve));
  });

  // The gateway answers from this process, so the program must not block it.
  const runProgram = (args) =>
    new Promise((resolve, reject) => {
      const child = spawn("python3", ["-", ...args]);
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
      child.stdin.end(REMOTE_GATEWAY_SCRIPT);
    });

  it("prints one line per request with its usage fields and nothing about accounts", async () => {
    const run = await runProgram([`${port}:all`, `${closedPort}:all`]);
    assert.equal(run.code, 0, run.stderr);
    const lines = run.stdout
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    // The program lists what the gateway lists; what is stored is decided here.
    assert.deepEqual(lines[0], { port, rows: 4 });
    assert.deepEqual(
      Object.keys(lines[1]).sort(),
      [
        "agent",
        "cache_read",
        "cache_write",
        "cost",
        "in",
        "kind",
        "model",
        "out",
        "session",
        "status",
        "t",
      ].sort()
    );
    assert.equal(lines[1].model, "glm-5.4");
    assert.equal(lines.length, 6);
    assert.equal(lines[4].t, "unreadable");
    // A gateway that is down answers for itself; the others are still listed.
    assert.equal(lines.at(-1).port, closedPort);
    assert.match(lines.at(-1).error, /Connection refused/);
  });

  it("copies what the source's gateways metered, and reports them next to the collectors", async () => {
    const source = insertSource({ gateways: `${port}` });
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
    });
    assert.deepEqual(result.magpie_gateways, {
      status: "ok",
      gateways: [{ port, status: "ok", period: "all", rows: 3 }],
    });
    assert.equal(sshCommands().at(-1), `python3 - ${port}:all`);
    assert.deepEqual(asked.at(-1), "/v1/magpie/usage/requests?period=all&limit=500&offset=0");
    assert.deepEqual(
      gatewayRows(source.id, port).map((row) => [
        row.at,
        row.agent,
        row.model,
        row.input_tokens,
        row.output_tokens,
        row.provider,
      ]),
      [
        [Date.parse("2026-10-01T02:00:00.123Z"), "claude", "glm-5.4", 100, 10, "claude"],
        [Date.parse("2026-10-01T11:00:00Z"), "codex", "gpt-x", 200, 20, "codex"],
        [Date.parse("2026-10-01T12:00:00Z"), "agy", "gemini-x", 99999, 999, null],
      ]
    );
    // The gateway is a collector, not a provider, and the source is fine.
    assert.equal(result.providers.opencode, undefined);
    assert.equal(stmts.getRemoteSource.get(source.id).status, "ok");
    assert.equal(
      JSON.parse(stmts.getRemoteSource.get(source.id).last_sync_counts).magpie_gateways.status,
      "ok"
    );

    // A regular sync asks for today's requests only, and leaves what came in
    // before its window alone.
    const again = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
    });
    assert.equal(sshCommands().at(-1), `python3 - ${port}:today`);
    assert.deepEqual(again.magpie_gateways, {
      status: "ok",
      gateways: [{ port, status: "ok", period: "today", rows: 0 }],
    });
    assert.equal(gatewayRows(source.id, port).length, 3);
  });

  it("reports a gateway that is down next to one that answered", async () => {
    const source = insertSource({ gateways: `${closedPort},${port}` });
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: quietImporter,
    });
    assert.equal(result.magpie_gateways.status, "error");
    const down = result.magpie_gateways.gateways.find((item) => item.port === closedPort);
    assert.equal(down.status, "error");
    assert.match(down.error, /Connection refused/);
    assert.deepEqual(
      result.magpie_gateways.gateways.find((item) => item.port === port),
      {
        port,
        status: "ok",
        period: "all",
        rows: 3,
      }
    );
    assert.equal(gatewayRows(source.id, closedPort).length, 0);
    // The source itself is fine: a gateway is a collector, not a provider.
    assert.equal(result.providers.claude.status, "ok");
    assert.equal(stmts.getRemoteSource.get(source.id).status, "ok");
    assert.equal(stmts.getGatewaySyncState.get(source.id, closedPort).status, "error");
  });

  it("reports a machine without python3 and keeps no copy for it", async () => {
    process.env.TEST_NO_PYTHON = "1";
    try {
      const source = insertSource({ gateways: `${port}` });
      const result = await remoteSync.syncSource({ db, stmts }, source, {
        importProvider: quietImporter,
      });
      assert.deepEqual(result.magpie_gateways, {
        status: "error",
        gateways: [
          { port, status: "error", error: "python3 is not installed on the remote machine" },
        ],
      });
      assert.equal(gatewayRows(source.id).length, 0);
      assert.equal(stmts.getGatewaySyncState.get(source.id, port).status, "error");
    } finally {
      delete process.env.TEST_NO_PYTHON;
    }
  });

  it("writes nothing for settings that changed while the gateways were read", async () => {
    const source = insertSource({ gateways: `${port},${closedPort}` });
    // The sync runs with the gateway list the source had before an edit.
    const stale = { ...source, remote_magpie_gateways: `${port}` };
    await assert.rejects(
      remoteSync.syncSource({ db, stmts }, stale, { importProvider: quietImporter }),
      (err) => err.code === "SOURCE_CHANGED"
    );
    assert.equal(gatewayRows(source.id).length, 0);
    assert.equal(stmts.listGatewaySyncStates.all(source.id).length, 0);
  });

  it("reads no gateway while the feature is switched off", async () => {
    process.env.DASHBOARD_GATEWAY_USAGE = "0";
    try {
      const before = sshCommands().length;
      const source = insertSource({ gateways: `${port}` });
      const result = await remoteSync.syncSource({ db, stmts }, source, {
        importProvider: quietImporter,
      });
      assert.equal(result.magpie_gateways, undefined);
      assert.equal(sshCommands().length, before);
      assert.equal(gatewayRows(source.id).length, 0);
    } finally {
      delete process.env.DASHBOARD_GATEWAY_USAGE;
    }
  });
});

describe("collectors: magpie usage", () => {
  it("rejects output that is not a session list", () => {
    for (const json of ["not json", "{}", '"text"']) {
      assert.throws(
        () => syncMagpieUsage({ db, stmts }, { json, isOwned: () => true }),
        /magpie returned/
      );
    }
  });
});
