/**
 * @file Synthetic API-path acceptance tests for Work Memory and Work Overview.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { after, before, test } = require("node:test");
const { spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { setTimeout: delay } = require("node:timers/promises");
const fixture = require("./fixtures/work-memory/gate.json");
const review = require("./fixtures/work-memory/review-gate.json");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-work-memory-"));
process.env.DASHBOARD_DB_PATH = path.join(root, "dashboard.db");
process.env.DASHBOARD_DATA_DIR = root;
process.env.CLAUDE_CONFIG_DIR = path.join(root, "claude");
process.env.CODEX_HOME = path.join(root, "codex");
const { db } = require("../db");
const { createApp } = require("../index");
const { getTranscriptSnapshotDir } = require("../lib/claude-home");
const iso = "2026-01-01T10:05:00.000Z";
const claude = path.join(root, "synthetic-claude.jsonl");
const codex = path.join(root, "synthetic-codex.jsonl");
const remote = path.join(root, "synthetic-remote.jsonl");
let server;
let base;
let twoShorts;

function jsonl(records) {
  return records.map((record) => JSON.stringify(record) + "\n").join("");
}

function user(text, uuid) {
  return { type: "user", uuid, timestamp: iso, message: { content: text } };
}

async function api(url, init) {
  const response = await fetch(base + "/api" + url, init);
  return { status: response.status, data: await response.json() };
}

async function get(url) {
  const result = await api(url);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data;
}

async function control(action, scope = "local") {
  const plan = ["backfill", "reauthorize"].includes(action)
    ? await get("/work-memory/index/authorization/" + action + "?sources=" + scope)
    : null;
  const result = await api("/work-memory/index/" + action + "?sources=" + scope, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirm: true, receipt: plan?.receipt }),
  });
  assert.equal(result.status, 202, JSON.stringify(result.data));
}

function search(q, source = "local") {
  return get("/work-memory/search?" + new URLSearchParams({ q, sources: source }));
}

function anchor(hit, extra = {}) {
  const params = new URLSearchParams({
    sources: hit.source,
    around_message_id: hit.message_id,
    revision: hit.revision,
    source_identity: hit.source_identity,
    agent_id: hit.agent_id,
    ...extra,
  });
  return get("/sessions/" + encodeURIComponent(hit.session_id) + "/transcript?" + params);
}

async function until(check, description) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(75);
  }
  assert.fail(description);
}

function nudge() {
  require("../websocket").broadcast("session_updated", { id: "synthetic-claude" });
}

before(async () => {
  fs.writeFileSync(claude, jsonl(fixture.claude));
  fs.writeFileSync(codex, jsonl(fixture.codex));
  fs.writeFileSync(remote, jsonl([user("excluded remote original", "remote-original")]));
  db.prepare("INSERT INTO remote_sources(id, label, host, status) VALUES (?, ?, ?, 'ok')").run(
    "src_example",
    "Synthetic mirror",
    "fixture.invalid"
  );
  const insert = db.prepare(`
    INSERT INTO sessions(id, name, cwd, source, provider, transcript_path, metadata)
    VALUES (?, ?, '/synthetic', ?, ?, ?, ?)
  `);
  insert.run("synthetic-claude", "Fixture Claude", "local", "claude", claude, null);
  insert.run("synthetic-codex", "Fixture Codex", "local", "codex", codex, null);
  insert.run("synthetic-remote", "Fixture remote", "src_example", "claude", remote, null);
  insert.run("synthetic-agy", "Fixture Antigravity", "local", "agy", null, null);
  const bot = path.join(root, "synthetic-bot.jsonl");
  fs.writeFileSync(bot, jsonl([user("automated bot input", "bot-message")]));
  insert.run("synthetic-bot", "Fixture bot", "local", "claude", bot, '{"origin":"bot"}');
  const subagents = path.join(root, "synthetic-claude", "subagents", "workflows", "fixture-run");
  fs.mkdirSync(subagents, { recursive: true });
  fs.writeFileSync(
    path.join(subagents, "agent-fixture-agent.jsonl"),
    jsonl([user("delegated workflow content", "workflow-prompt")])
  );
  db.prepare(
    `
    INSERT INTO dashboard_runs(id, session_id, provider, mode, cwd, status, started_at)
      VALUES ('fixture-execution', 'synthetic-claude', 'claude', 'headless', '/synthetic',
        'completed', ?)
  `
  ).run(iso);
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  base = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
});

test("G1: opt-in and stable original Prompt search through the dashboard HTTP entry point", async () => {
  assert.equal((await search("继续")).hits.length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wm_records").get().n, 0);
  await control("backfill");
  await until(
    async () => (await search("排队输入")).hits.length === 1,
    "Claude stream not indexed"
  );
  await until(async () => (await search("昨天那个")).hits.length === 1, "Codex stream not indexed");

  twoShorts = (await search("继续")).hits.filter((hit) => hit.session_id === "synthetic-claude");
  assert.equal(twoShorts.length, 2);
  assert.notEqual(twoShorts[0].message_id, twoShorts[1].message_id);
  const latest = await anchor(twoShorts[0], { after_count: "0", before_count: "1" });
  assert.equal(latest.status, "ok");
  assert.deepEqual(
    latest.messages.map((entry) => entry.message_id),
    [twoShorts[1].message_id, twoShorts[0].message_id]
  );
  const previous = await anchor(twoShorts[0], {
    context_cursor: latest.before,
    direction: "before",
  });
  assert(previous.messages.some((message) => message.text === "第二个方案"));
  const next = await anchor(twoShorts[0], { context_cursor: latest.after, direction: "after" });
  assert.deepEqual(
    next.messages.map((message) => message.text),
    ["排队输入"]
  );

  const claudePrompt = (await search("费用")).hits;
  assert.equal(claudePrompt.length, 1, "paired Codex records count as one prompt");
  assert.equal(claudePrompt[0].provider, "codex");
  assert.equal((await search("metadata")).hits.length, 0);
  assert.equal((await search("workflow content")).hits.length, 0);
  assert.equal((await search("automated bot input")).hits.length, 0);
  assert.equal((await search("private tool output")).hits.length, 0);

  const rich = (await search("🎯")).hits[0];
  const context = await anchor(rich, { start: String(rich.range[0]), end: String(rich.range[1]) });
  assert.equal(context.status, "ok");
  assert.equal(context.range[1] - context.range[0], 2);
  assert.equal(
    context.messages.find((message) => message.message_id === rich.message_id).text,
    "CCAM 首页去金额化 🎯\n保留用量页"
  );

  const index = await get("/work-memory/index/status?sources=local");
  assert(index.groups.some((group) => group.provider === "agy" && group.gaps === 1));
  const trend = await get("/work-overview?from=2026-01-01&sources=local");
  assert.equal(trend.series.length, 14);
  assert.deepEqual(trend.series[0], { date: "2026-01-01", human_inputs: 7, recorded_runs: 1 });
  assert.equal(trend.series[1].human_inputs, null);
  assert.equal((await api("/sessions/synthetic-claude/transcript?limit=1")).status, 200);
});

test("G1: source, provider, and mutation scope are enforced", async () => {
  assert.equal((await search("excluded remote")).hits.length, 0);
  await control("backfill", "src_example");
  const result = await until(
    async () => (await search("excluded remote", "src_example")).hits[0],
    "Remote mirror fixture not indexed"
  );
  assert.equal((await search("excluded remote", "local")).hits.length, 0);
  assert.equal((await get("/work-memory/search?q=excluded&providers=codex")).hits.length, 0);
  const badScope = await api(
    `/sessions/synthetic-remote/transcript?sources=local&around_message_id=${result.message_id}`
  );
  assert.equal(badScope.status, 404);
  assert.equal((await api("/work-memory/index/backfill", { method: "POST" })).status, 400);
  await control("clear", "src_example");
  assert.equal((await search("excluded remote", "src_example")).hits.length, 0);
  assert.equal((await search("继续", "local")).hits.length, 3);
  assert(fs.existsSync(remote), "clearing the derived index leaves the source file intact");
});

test("G1: complete-line checkpoints, repeat scans, pause/resume and rewrites", async () => {
  const originalSize = fs.statSync(claude).size;
  const appended = jsonl([user("synthetic incremental addition", "inc")]);
  fs.appendFileSync(claude, appended.slice(0, -3));
  nudge();
  await until(async () => {
    const stream = db
      .prepare(
        "SELECT * FROM wm_streams WHERE session_id = 'synthetic-claude' AND agent_id = 'main'"
      )
      .get();
    return stream?.state === "partial" && stream.byte_offset === originalSize;
  }, "Checkpoint crossed an incomplete record");
  assert.equal((await search("incremental addition")).hits.length, 0);

  await control("pause");
  fs.appendFileSync(claude, appended.slice(-3));
  nudge();
  await delay(430);
  assert.equal((await search("incremental addition")).hits.length, 0);
  await control("resume");
  const hit = await until(
    async () => (await search("incremental addition")).hits[0],
    "Resumed index did not ingest the completed record"
  );
  assert.equal((await anchor(hit)).status, "ok");
  const before = db.prepare("SELECT COUNT(*) AS n FROM wm_records").get().n;
  for (let i = 0; i < 3; i++) {
    nudge();
    await delay(400);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wm_records").get().n, before);
  assert.equal((await search("incremental addition")).hits[0].message_id, hit.message_id);

  const lasting = (await search("第二个方案")).hits[0];
  const replacement = jsonl([
    user("prepended record", "new-record"),
    ...fixture.claude.map((record) =>
      record.uuid === "synthetic-a-2"
        ? { ...record, message: { content: "第二个方案已修改" } }
        : record
    ),
  ]);
  fs.writeFileSync(claude, replacement);
  nudge();
  await until(
    async () => (await search("方案已修改")).hits.length === 1,
    "Changed original not searchable"
  );
  assert.equal((await search("方案已修改")).hits[0].message_id, lasting.message_id);
  assert.equal((await anchor(lasting)).status, "changed");
  assert.equal((await anchor(twoShorts[0])).status, "ambiguous");
  assert.equal((await anchor(hit)).status, "unavailable");
  assert.equal((await search("incremental addition")).hits.length, 0);

  const snapshot = getTranscriptSnapshotDir();
  fs.mkdirSync(snapshot, { recursive: true });
  fs.writeFileSync(path.join(snapshot, "synthetic-claude.jsonl.gz"), gzipSync(replacement));
  fs.unlinkSync(claude);
  nudge();
  const compressedHit = await until(async () => {
    const h = (await search("方案已修改")).hits[0];
    return h && (await anchor(h)).status === "ok" && h;
  }, "Compressed snapshot did not replace the live source");
  assert.equal(compressedHit.message_id, lasting.message_id);

  db.prepare("DELETE FROM sessions WHERE id = ?").run("synthetic-claude");
  assert.equal((await search("方案已修改")).hits.length, 0);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM wm_prompt_fts WHERE body LIKE '%方案已修改%'").get().n,
    0
  );
});

test("G1: a fresh process resumes leased work from its committed checkpoint", async () => {
  const file = path.join(root, "restart-fixture.jsonl");
  fs.writeFileSync(
    file,
    jsonl(
      Array.from({ length: 400 }, (_, index) =>
        user("restart fixture " + index, "restart-" + index)
      )
    )
  );
  db.prepare("INSERT INTO sessions(id, name, transcript_path) VALUES (?, ?, ?)").run(
    "synthetic-restart",
    "Restart fixture",
    file
  );

  const script = `
    const { db } = require("./server/db");
    const { createIndexer } = require("./server/lib/work-memory/indexer");
    const session = db.prepare("SELECT * FROM sessions WHERE id = 'synthetic-restart'").get();
    if (process.argv[1] === "halt") {
      const prepare = db.prepare.bind(db);
      db.prepare = (sql) => {
        const statement = prepare(sql);
        if (!sql.includes("UPDATE wm_streams SET byte_offset")) return statement;
        return { run: (...args) => {
          const result = statement.run(...args);
          setImmediate(() => process.exit(52));
          return result;
        } };
      };
    }
    createIndexer(db).scanSession(session).then(() => db.close());
  `;
  function run(phase) {
    return spawnSync(process.execPath, ["-e", script, phase], {
      cwd: path.join(__dirname, "..", ".."),
      encoding: "utf8",
      timeout: 8000,
    });
  }
  const interrupted = run("halt");
  assert.equal(interrupted.status, 52, interrupted.stderr);
  const row = db.prepare("SELECT * FROM wm_streams WHERE session_id = 'synthetic-restart'");
  const committed = row.get();
  assert.equal(committed.state, "reading");
  assert.equal(committed.line, 128);
  assert(committed.byte_offset > 0 && committed.byte_offset < fs.statSync(file).size);

  const resumed = run("resume");
  assert.equal(resumed.status, 0, resumed.stderr);
  const recovered = row.get();
  assert.equal(recovered.state, "ready");
  assert.equal(recovered.generation, committed.generation);
  assert.equal(recovered.byte_offset, fs.statSync(file).size);
  assert.equal(recovered.line, 400);
  assert.equal((await search("restart fixture 399")).hits.length, 1);
});

function insertFixture(id, records, source = "local", cwd = "/synthetic/public") {
  const file = path.join(root, id + ".jsonl");
  fs.writeFileSync(file, jsonl(records));
  db.prepare("INSERT INTO sessions(id, cwd, transcript_path, source) VALUES (?, ?, ?, ?)").run(
    id,
    cwd,
    file,
    source
  );
  return file;
}

function notifyFixture(id) {
  require("../websocket").broadcast("session_updated", { id });
}

function fixtureHit(q, id, source = "local") {
  return until(
    async () => (await search(q, source)).hits.find((hit) => hit.session_id === id),
    "Expected indexed synthetic prompt: " + id
  );
}

function fixtureStream(id) {
  return db.prepare("SELECT * FROM wm_streams WHERE session_id = ? AND agent_id = 'main'").get(id);
}

test("review gate: same-text UUID replacement, ambiguous short input and >64 KB mixed edits", async () => {
  const id = "review-identity";
  const old = Array.from({ length: review.prefixRecordCount }, (_, i) =>
    user("fixture history line " + i, "review-history-" + i)
  );
  const i = review.largeRecordPosition;
  old[i] = user(review.largeOld + " " + "x".repeat(review.largeBytePadding), "review-big");
  old[15] = user(review.sameText, review.firstUuid);
  old[7] = user(review.oldNeighbours[0], "target-a-start");
  old[8] = { type: "user", message: { content: review.continuation } };
  old[9] = user(review.oldNeighbours[1], "target-a-close");
  const file = insertFixture(id, old);
  notifyFixture(id);
  const oldNative = await fixtureHit(review.sameText, id);
  const oldShort = await fixtureHit(review.continuation, id);
  const oldLarge = await fixtureHit(review.largeOld, id);
  assert.equal((await anchor(oldShort)).status, "ok");

  const next = [...old];
  next[7] = user(review.newNeighbours[0], "target-b-start");
  next[9] = user(review.newNeighbours[1], "target-b-close");
  next[15] = user(review.sameText, review.replacementUuid);
  next[i] = user(review.largeNew + " " + "x".repeat(review.largeBytePadding), "review-big");
  const changedPrefix = jsonl(next);
  assert.equal(Buffer.byteLength(changedPrefix), fs.statSync(file).size);
  assert(Buffer.byteLength(jsonl([next[i]])) > 64 * 1024);
  fs.writeFileSync(
    file,
    changedPrefix + jsonl([user("fixture appended after mixed changes", "review-append")])
  );

  assert.notEqual((await anchor(oldNative)).status, "ok");
  notifyFixture(id);
  await fixtureHit("appended after mixed changes", id);
  const replacement = await fixtureHit(review.sameText, id);
  const recreated = await fixtureHit(review.continuation, id);
  const large = await fixtureHit(review.largeNew, id);
  assert.notEqual(replacement.message_id, oldNative.message_id);
  assert.notEqual(recreated.message_id, oldShort.message_id);
  assert.equal((await anchor(oldShort)).status, "ambiguous");
  assert.equal((await anchor(oldNative)).status, "unavailable");
  assert.equal((await anchor(oldLarge)).status, "changed");
  assert.equal((await anchor(large)).status, "ok");
  assert.equal((await search(review.largeOld)).hits.length, 0);
  const stream = fixtureStream(id);
  const digestSize = db
    .prepare(
      `
    SELECT SUM(byte_length) AS n FROM wm_blocks WHERE stream_id = ? AND generation = ?
  `
    )
    .get(stream.id, stream.generation).n;
  assert.equal(digestSize, stream.byte_offset);

  const equalLengthRename = next.map((record) =>
    record.uuid === review.replacementUuid ? { ...record, uuid: review.firstUuid } : record
  );
  const suffix = jsonl([user("fixture appended after mixed changes", "review-append")]);
  fs.writeFileSync(file, jsonl(equalLengthRename) + suffix);
  assert.equal(fs.statSync(file).size, stream.byte_offset);
  notifyFixture(id);
  await until(
    async () =>
      (await search(review.sameText)).hits.some((hit) => hit.message_id === oldNative.message_id),
    "Exact equal-length rewrite was not detected"
  );
  assert.equal((await anchor(replacement)).status, "unavailable");

  fs.truncateSync(file, Buffer.byteLength(jsonl(equalLengthRename.slice(0, 10))));
  notifyFixture(id);
  await until(
    () =>
      fixtureStream(id).generation > stream.generation &&
      fixtureStream(id).state === "ready" &&
      fixtureStream(id).line === 10,
    "Truncated stream wasn't rebuilt"
  );
  assert.equal((await anchor(large)).status, "unavailable");
});

test("review gate: a source lifecycle cannot implicitly authorize retained or re-registered history", async () => {
  const id = "review-owner";
  const source = "src_review_owner";
  const register = () =>
    db
      .prepare("INSERT INTO remote_sources (id, label, host, status) VALUES (?, ?, ?, 'ok')")
      .run(source, "Synthetic ownership source", "fixture.invalid");
  register();
  insertFixture(id, [user("synthetic ownership retained", "owner-prompt")], source);
  await control("backfill", source);
  await fixtureHit("ownership retained", id, source);
  await control("pause", source);
  await control("backfill", source);
  assert.equal(
    db.prepare("SELECT paused FROM wm_enrollment WHERE source = ?").get(source).paused,
    1
  );

  assert.equal((await api("/remote-sources/" + source, { method: "DELETE" })).status, 200);
  assert.equal(db.prepare("SELECT source FROM sessions WHERE id = ?").get(id).source, "local");
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM wm_streams WHERE session_id = ?").get(id).n,
    0
  );
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS n FROM wm_prompt_fts WHERE body LIKE '%ownership retained%'")
      .get().n,
    0
  );
  notifyFixture(id);
  await control("resume", "local");
  await delay(430);
  assert.equal((await search("ownership retained")).hits.length, 0);
  await control("backfill", "local");
  assert.equal((await search("ownership retained")).hits.length, 0);
  await control("reauthorize", "local");
  await fixtureHit("ownership retained", id);

  register();
  db.prepare("UPDATE sessions SET source = ? WHERE id = ?").run(source, id);
  assert.equal((await search("ownership retained")).hits.length, 0);
  await control("resume", source);
  assert.equal((await search("ownership retained", source)).hits.length, 0);
  await control("backfill", source);
  assert.equal((await search("ownership retained", source)).hits.length, 0);
  await control("reauthorize", source);
  await fixtureHit("ownership retained", id, source);
  assert.equal(
    (await api("/remote-sources/" + source + "?purge=true", { method: "DELETE" })).status,
    200
  );
  assert.equal(db.prepare("SELECT 1 FROM sessions WHERE id = ?").get(id), undefined);
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS n FROM wm_prompt_fts WHERE body LIKE '%ownership retained%'")
      .get().n,
    0
  );
});

test("review gate: exclusions, compaction, unknown dates, and retention of compressed prompts", async () => {
  const privateId = "review-excluded-project";
  const privateFile = insertFixture(
    privateId,
    [user(review.excludedText, "private-entry")],
    "local",
    review.excludedProject
  );
  notifyFixture(privateId);
  await fixtureHit(review.excludedText, privateId);
  async function exclude(directories) {
    const result = await api("/work-memory/index/exclusions", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ directories, confirm: true }),
    });
    assert.equal(result.status, 200);
  }
  await exclude([review.excludedProject]);
  assert.equal((await search(review.excludedText)).hits.length, 0);
  await control("backfill");
  assert.equal((await search(review.excludedText)).hits.length, 0);
  assert(fs.existsSync(privateFile));
  const sensitiveId = "review-default-excluded";
  insertFixture(
    sensitiveId,
    [user("default sensitive directory fixture", "sensitive-entry")],
    "local",
    "/synthetic/.ssh"
  );
  await exclude([]);
  await control("reauthorize");
  await fixtureHit(review.excludedText, privateId);
  assert.equal((await search("default sensitive directory fixture")).hits.length, 0);

  const qualifiedId = "review-compressed";
  const snapshot = getTranscriptSnapshotDir();
  fs.mkdirSync(snapshot, { recursive: true });
  fs.writeFileSync(
    path.join(snapshot, qualifiedId + ".jsonl.gz"),
    gzipSync(
      jsonl([
        { ...user(review.compactSummary, "compaction-summary"), isCompactSummary: true },
        { type: "user", uuid: "undated-item", message: { content: review.undatedInput } },
        {
          type: "assistant",
          uuid: "reply-item",
          message: { content: "transient assistant context fixture" },
        },
      ])
    )
  );
  db.prepare("INSERT INTO sessions(id, cwd) VALUES (?, '/synthetic/public')").run(qualifiedId);
  notifyFixture(qualifiedId);
  const hit = await fixtureHit(review.undatedInput, qualifiedId);
  const context = await anchor(hit);
  assert.equal(context.status, "ok");
  assert(context.messages.some((entry) => entry.text === "transient assistant context fixture"));
  assert.equal((await search(review.compactSummary)).hits.length, 0);
  const stream = fixtureStream(qualifiedId);
  assert.equal(
    db
      .prepare("SELECT body FROM wm_records WHERE stream_id = ? AND role = 'assistant'")
      .get(stream.id).body,
    null
  );
  const trend = await get("/work-overview?from=2031-01-01&sources=local");
  assert(trend.coverage.unknown_dates > 0);
  assert.equal(trend.series[0].human_inputs, null);
});

test("review gate: two-character Chinese search responds during background indexing", async () => {
  const id = "review-concurrent";
  insertFixture(
    id,
    Array.from({ length: 35000 }, (_, i) =>
      user("并发基础 synthetic load fixture " + i, "concurrent-row-" + i)
    )
  );
  notifyFixture(id);
  await until(() => fixtureStream(id)?.state === "reading", "Background scan was not observable");
  const readings = [];
  for (let i = 0; i < 8; i++) {
    const started = performance.now();
    const [{ hits }, state] = await Promise.all([
      search("继续"),
      get("/work-memory/index/status?sources=local"),
    ]);
    assert(hits.length > 0);
    assert(state.groups.length > 0);
    readings.push(performance.now() - started);
  }
  assert.equal(readings.length, 8);
  console.log(
    "Synthetic concurrent Chinese query timings (ms):",
    readings.map((ms) => Math.round(ms)).join(", ")
  );
  await until(() => fixtureStream(id)?.state === "ready", "Background full scan did not finish");
});
