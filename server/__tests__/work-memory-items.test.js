/**
 * @file Synthetic Work Item acceptance tests through the authenticated Express entry points.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const files = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-items-"));
process.env.DASHBOARD_DB_PATH = path.join(dir, "items.db");
process.env.DASHBOARD_DATA_DIR = dir;
process.env.CLAUDE_CONFIG_DIR = path.join(dir, "claude");
process.env.CODEX_HOME = path.join(dir, "codex");
const { db } = require("../db");
const { createApp } = require("../index");
const { broadcast } = require("../websocket");
const { createWorkMemory } = require("../lib/work-memory/service");
const { migrateWorkItems } = require("../lib/work-memory/item-schema");
const transcripts = createWorkMemory(db);

const now = "2026-02-01T09:00:00.000Z";
const prompt = "聚合很重要 🎯 / 修复不同任务";
const records = (uuid, content, type = "user") => ({
  type,
  uuid,
  timestamp: now,
  message: { content },
});
const jsonl = (items) => items.map((item) => JSON.stringify(item) + "\n").join("");
let base;
let server;
const root = "/work-memory/items";
const fixtureFiles = {};

function seed(
  id,
  messages,
  { source = "local", provider = "claude", metadata = null, cwd = "/synthetic/project" } = {}
) {
  const file = path.join(dir, id + ".jsonl");
  fixtureFiles[id] = file;
  fs.writeFileSync(file, jsonl(messages));
  db.prepare(
    "INSERT INTO sessions(id,cwd,source,provider,transcript_path,metadata) VALUES (?,?,?,?,?,?)"
  ).run(id, cwd, source, provider, file, metadata && JSON.stringify(metadata));
}

async function request(route, body, method = body ? "POST" : "GET", expected = 200) {
  const response = await fetch(base + "/api" + route, {
    method,
    headers: { "content-type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  return data;
}

async function until(check) {
  for (let i = 0; i < 100; i++) {
    const result = await check();
    if (result) return result;
    await delay(35);
  }
  assert.fail("Synthetic transcript was not indexed");
}

async function hit(query, id) {
  return until(async () =>
    (await request("/work-memory/search?" + new URLSearchParams({ q: query }))).hits.find(
      (result) => result.session_id === id
    )
  );
}

async function enroll(action, query = "") {
  const preview = await request("/work-memory/index/authorization/" + action + query);
  await request(
    "/work-memory/index/" + action + query,
    { confirm: true, receipt: preview.receipt },
    "POST",
    202
  );
  return preview;
}

function internalIdentity(sessionId, agentId, runId) {
  const session = db
    .prepare(
      `SELECT s.*, COALESCE(e.epoch,0) AS epoch FROM sessions s
    LEFT JOIN wm_session_epochs e ON e.session_id=s.id WHERE s.id=?`
    )
    .get(sessionId);
  return transcripts.identity(session, agentId, runId);
}

async function add(item, match, span = null) {
  return request(root + "/" + item.id + "/evidence", {
    version: item.version,
    anchor: {
      session_id: match.session_id,
      message_id: match.message_id,
      revision: match.revision,
      source_identity:
        match.source_identity || internalIdentity(match.session_id, match.agent_id, match.run_id),
      agent_id: match.agent_id,
      run_id: match.run_id,
      span,
    },
  });
}

before(async () => {
  seed("alpha", [
    records("alpha1", prompt),
    records("alpha2", "匹配的首轮回复", "assistant"),
    records("alpha3", "无关的后续题材"),
  ]);
  seed("beta", [
    records("beta1", "跨会话继续事项"),
    records("beta2", "该事项的第二次答复", "assistant"),
  ]);
  db.prepare(
    "INSERT INTO remote_sources(id,label,host,status) VALUES ('src_phase2','Synthetic remote','fixture.invalid','ok')"
  ).run();
  seed("remote-item", [records("remote1", "隐藏来源正文")], { source: "src_phase2" });
  seed("bot-one", [records("bot1", "Synthetic scheduled run")], {
    metadata: {
      bot_template_id: "fixture-schedule",
      bot_run_id: "fixture-run-1",
      orca_task_id: "fixture-task",
      dispatch_id: "fixture-dispatch",
    },
  });
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  base = "http://127.0.0.1:" + server.address().port;
  const preview = await enroll("backfill");
  assert.equal(preview.sessions, 4);
  await hit("跨会话", "beta");
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("G2 spans, distinct turns, cross-session timeline, scoped and bounded export", async () => {
  const left = await request(
    root,
    { title: "Aggregate", tags: ["fixture"], projects: ["local project"] },
    "POST",
    201
  );
  const right = await request(root, { title: "Repair" }, "POST", 201);
  const match = await hit("聚合", "alpha");
  const firstSpan = [0, prompt.indexOf(" /")];
  const secondSpan = [prompt.indexOf("修复"), prompt.length];
  const a = await add(left, match, firstSpan);
  const b = await add(right, match, secondSpan);
  const other = await add(a.item, await hit("跨会话", "beta"));
  const first = await request(root + "/" + left.id);
  const second = await request(root + "/" + right.id);
  assert.equal(first.timeline.length, 2);
  const selection = first.timeline.find((entry) => entry.id === a.evidence_id);
  assert.equal(selection.turn_id, second.timeline[0].turn_id);
  assert.equal(selection.messages[0].text, "聚合很重要 🎯");
  assert.equal(second.timeline[0].messages[0].text, "修复不同任务");
  const duplicate = await add(other.item, match, firstSpan);
  assert.equal(duplicate.evidence_id, a.evidence_id);
  assert.equal(duplicate.item.version, other.item.version);
  assert.equal((await request(root + "?project=local%20project&tag=fixture")).items.length, 1);
  const output = await request(root + "/" + left.id + "/export?format=json");
  const exported = JSON.parse(output.content);
  assert.equal(exported.evidence.length, 2);
  assert(output.content.includes("该事项的第二次答复"));
  for (const unwanted of ["修复不同任务", "匹配的首轮回复", "无关的后续题材", "隐藏来源正文"])
    assert(!output.content.includes(unwanted));
  const inputs = await request(root + "/" + left.id + "/export?format=md&mode=inputs");
  assert(
    inputs.content.includes("聚合很重要 🎯") && !inputs.content.includes("该事项的第二次答复")
  );
  const remote = await add(b.item, await hit("隐藏来源", "remote-item"));
  await request(root + "/" + remote.item.id + "?sources=local", null, "GET", 404);
  await request(root + "/" + remote.item.id + "/export?sources=local", null, "GET", 404);
  assert(
    !(await request(root + "?sources=local")).items.some((item) => item.id === remote.item.id)
  );
});

test("G2 version collisions and auditable reject, split, move, merge and undo", async () => {
  let item = await request(root, { title: "Correction" }, "POST", 201);
  const target = await request(root, { title: "Destination" }, "POST", 201);
  const match = await hit("跨会话", "beta");
  const attached = await add(item, match);
  const at = root + "/" + item.id;
  const old = attached.item.version;
  const results = await Promise.all(
    ["active", "review"].map((status) =>
      fetch(base + "/api" + at, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, version: old }),
      }).then((response) => response.status)
    )
  );
  assert.deepEqual(results.sort(), [200, 409]);
  item = (await request(at)).item;
  const rejected = await request(at + "/decision", {
    version: item.version,
    ids: [attached.evidence_id],
    decision: "rejected",
  });
  await request(
    at + "/evidence",
    {
      version: rejected.version,
      anchor: {
        session_id: match.session_id,
        message_id: match.message_id,
        revision: match.revision,
        source_identity:
          match.source_identity || internalIdentity(match.session_id, match.agent_id, match.run_id),
      },
    },
    "POST",
    409
  );
  assert.equal((await request(at)).timeline[0].decision, "rejected");
  item = await request(at + "/decision", {
    version: rejected.version,
    ids: [attached.evidence_id],
    decision: "linked",
  });
  const split = await request(at + "/split", {
    version: item.version,
    ids: [attached.evidence_id],
    title: "Split item",
  });
  const splitView = await request(root + "/" + split.target.id);
  const moved = await request(root + "/" + split.target.id + "/move", {
    version: split.target.version,
    ids: [splitView.timeline[0].id],
    target_id: target.id,
    target_version: target.version,
  });
  const merged = await request(root + "/" + split.target.id + "/merge", {
    version: moved.item.version,
    target_id: target.id,
    target_version: moved.target.version,
  });
  assert.equal(merged.item.status, "archived");
  const history = (await request(root + "/" + target.id)).history;
  await request(root + "/" + target.id + "/undo", {
    version: merged.target.version,
    change_id: history[0].id,
  });
  assert.equal((await request(root + "/" + split.target.id)).item.status, "open");
});

test("G2 evidence survives high-frequency appends and verification without rebinding", async () => {
  const id = "long-running-fixture";
  seed(id, [
    records("long-opener", "Long transcript evidence"),
    records("long-close", "Bounded original reply", "assistant"),
    records("unlinked-turn", "Unlinked background history"),
    ...Array.from({ length: 10000 }, (_, index) =>
      records("long-history-" + index, "Unlinked follower " + index, "assistant")
    ),
  ]);
  broadcast("session_updated", { id });
  let item = await request(root, { title: "Active evidence" }, "POST", 201);
  const match = await hit("Long transcript evidence", id);
  const attached = await add(item, match);
  item = attached.item;
  const at = root + "/" + item.id;
  const path = fixtureFiles[id];
  const statuses = [];
  for (let i = 0; i < 24; i++) {
    fs.appendFileSync(path, jsonl([records("freq-" + i, "追加测试 " + i)]));
    broadcast("session_updated", { id });
    const [state] = await Promise.all([
      request(at),
      request("/work-memory/search?q=" + encodeURIComponent("跨会")),
    ]);
    assert.equal(state.timeline[0].id, attached.evidence_id);
    assert.equal(state.timeline[0].decision, "linked");
    statuses.push(state.timeline[0].status);
  }
  assert(statuses.includes("verifying"));
  assert(
    (
      await until(async () => {
        const state = await request(at);
        return state.timeline[0]?.status === "ok" && state;
      })
    ).timeline[0].messages.some((message) => message.text === "Long transcript evidence")
  );
  fs.unlinkSync(path);
  broadcast("session_updated", { id });
  const missing = await request(at);
  assert.equal(missing.timeline[0].status, "unavailable");
  assert.equal(missing.timeline[0].id, attached.evidence_id);
  assert.equal(missing.timeline[0].decision, "linked");
});

test("G2 scheduled runs and evidence are distinct from item creation", async () => {
  const baseline = (await request(root)).items.length;
  for (let i = 2; i <= 100; i++)
    seed("bot-run-" + i, [records("run-" + i, "Normal scheduled check")], {
      metadata: { bot_template_id: "fixture-schedule", bot_run_id: "fixture-run-" + i },
    });
  assert.equal((await request(root)).items.length, baseline);
  assert.equal((await request("/work-memory/search?q=Synthetic%20scheduled")).hits.length, 0);
  const bot = (await request("/work-memory/evidence-candidates/bot-one")).hits[0];
  assert.equal(bot.origin, "bot");
  assert.equal(
    (await request("/work-memory/evidence-candidates/bot-one?sources=src_phase2")).hits.length,
    0
  );
  const item = await request(root, { title: "Scheduled failure review" }, "POST", 201);
  await add(item, bot);
  const entry = (await request(root + "/" + item.id)).timeline[0];
  assert.equal(entry.provenance.origin, "bot");
  assert.equal(entry.provenance.bot_template_id, "fixture-schedule");
  assert.equal(entry.provenance.bot_run_id, "fixture-run-1");
  assert.equal(entry.provenance.orca_dispatch_id, "fixture-dispatch");
});

test("G2 source reauthorization requires a current preview and cannot rebind historical evidence", async () => {
  const remote = await hit("隐藏来源", "remote-item");
  const item = await request(root, { title: "Historical ownership" }, "POST", 201);
  const linked = await add(item, remote);
  const route = root + "/" + item.id;
  db.prepare(
    "UPDATE remote_sources SET host='another-fixture.invalid' WHERE id='src_phase2'"
  ).run();
  fs.appendFileSync(
    fixtureFiles["remote-item"],
    jsonl([records("remote2", "Different remote reply", "assistant")])
  );
  const obsolete = await request("/work-memory/index/authorization/backfill?sources=src_phase2");
  assert.equal(obsolete.sessions, 0);
  seed("new-remote", [records("nr1", "new source item")], { source: "src_phase2" });
  await request(
    "/work-memory/index/backfill?sources=src_phase2",
    { confirm: true, receipt: obsolete.receipt },
    "POST",
    409
  );
  assert.equal((await enroll("backfill", "?sources=src_phase2")).sessions, 1);
  assert.equal((await request(route)).timeline[0].id, linked.evidence_id);
  assert.equal(
    (await request("/work-memory/search?q=" + encodeURIComponent("隐藏来源"))).hits.length,
    0
  );
  assert.equal((await enroll("reauthorize", "?sources=src_phase2")).sessions, 1);
  const replacement = await hit("隐藏来源", "remote-item");
  assert.equal(replacement.message_id, remote.message_id);
  assert.equal(replacement.revision, remote.revision);
  assert.notEqual(replacement.source_identity, remote.source_identity);
  const original =
    "/sessions/remote-item/transcript?" +
    new URLSearchParams({
      around_message_id: remote.message_id,
      revision: remote.revision,
      sources: "src_phase2",
    });
  assert.equal((await request(original)).status, "unavailable");
  assert.equal(
    (await request(original + "&source_identity=" + remote.source_identity)).status,
    "unavailable"
  );
  const current = await request(original + "&source_identity=" + replacement.source_identity);
  assert(current.messages.some((message) => message.text === "Different remote reply"));
  await request(route + "/evidence", { version: linked.item.version, anchor: remote }, "POST", 409);
  const detail = await request(route);
  assert.deepEqual(detail.timeline[0], {
    id: linked.evidence_id,
    decision: "linked",
    status: "unavailable",
  });
});

test("G2 delegated evidence retains its exact parent and is excluded from human-input exports", async () => {
  const id = "phase2-parent";
  seed(id, [records("parent1", "Root conversation")]);
  const agents = path.join(dir, id, "subagents", "workflows", "wf-phase2");
  fs.mkdirSync(agents, { recursive: true });
  fs.writeFileSync(
    path.join(agents, "agent-child-phase2.jsonl"),
    jsonl([records("child1", "Scoped delegated evidence")])
  );
  db.prepare(
    "INSERT INTO agents(id,session_id,name,type) VALUES ('parent-phase2',?,'Parent','main')"
  ).run(id);
  db.prepare(
    `
    INSERT INTO agents(id,session_id,name,type,parent_agent_id,workflow_run_id)
    VALUES ('child-phase2',?,'Child','subagent','parent-phase2','wf-phase2')
  `
  ).run(id);
  broadcast("session_updated", { id });
  const record = await until(async () =>
    (await request("/work-memory/evidence-candidates/" + id)).hits.find(
      (entry) => entry.agent_id === "child-phase2"
    )
  );
  assert.equal(record.run_id, "wf-phase2");
  assert.equal(record.origin, "delegated");
  assert.equal((await request("/work-memory/search?q=Scoped%20delegated")).hits.length, 0);
  const item = await request(root, { title: "Delegated work" }, "POST", 201);
  await add(item, record);
  const entry = (await request(root + "/" + item.id)).timeline[0];
  assert.equal(entry.provenance.origin, "delegated");
  assert.equal(entry.provenance.parent_agent_id, "parent-phase2");
  assert.equal(entry.provenance.run_id, "wf-phase2");
  assert(
    !(await request(root + "/" + item.id + "/export?mode=inputs")).content.includes(
      "Scoped delegated evidence"
    )
  );
});

test("G2 clearing the derived index preserves manual decisions without searchable original bodies", async () => {
  const match = await hit("聚合", "alpha");
  const item = await request(root, { title: "Retention fixture" }, "POST", 201);
  const attached = await add(item, match, [0, 2]);
  const route = root + "/" + item.id;
  await request("/work-memory/index/clear?sources=local", { confirm: true }, "POST", 202);
  const cleared = await request(route);
  assert.equal(cleared.timeline[0].id, attached.evidence_id);
  assert.equal(cleared.timeline[0].status, "unavailable");
  assert(!(await request(route + "/export?format=json")).content.includes("聚合"));
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM wm_evidence WHERE id=?").get(attached.evidence_id).n,
    1
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM wm_records WHERE body LIKE '%聚合%'").get().n,
    0
  );
});

test("G2 review: hidden inputs, broken lines, and branches stop whole-turn evidence", async () => {
  await enroll("backfill", "?sources=local");
  const variants = [
    [records("image", [{ type: "image", source: { type: "base64", data: "AA==" } }])],
    [records("long", "x".repeat(256 * 1024 + 1))],
    [records("malformed-structure", { type: "invalid" })],
    ["malformed-json"],
    [{ ...records("branch", "unrelated first reply", "assistant"), parentUuid: "other branch" }],
  ];
  for (const [i, [boundary]] of variants.entries()) {
    const id = "safe-turn-" + i;
    const prompt = "Safe boundary prompt " + i;
    seed(id, [
      records("safe", prompt),
      records("safe-reply", "Known scoped reply", "assistant"),
      boundary,
      records("unrelated", "Reply from another item", "assistant"),
    ]);
    if (typeof boundary === "string") {
      const source = fs.readFileSync(fixtureFiles[id], "utf8");
      fs.writeFileSync(fixtureFiles[id], source.replace(JSON.stringify(boundary), "{bad json"));
    }
    broadcast("session_updated", { id });
    const item = await request(root, { title: "Unknown boundary" }, "POST", 201);
    await add(item, await hit(prompt, id));
    const result = await request(root + "/" + item.id + "/export?format=json");
    const [entry] = JSON.parse(result.content).evidence;
    assert(entry.incomplete);
    assert.deepEqual(
      entry.messages.map(({ text }) => text),
      [prompt, "Known scoped reply"]
    );
  }
});

test("G2 review: clear between two evidence reads prevents previously loaded text from escaping", async () => {
  const id = "async-export-second";
  seed(id, [
    { ...records("export2", "Second private synthetic document"), timestamp: "2026-02-01T10:00Z" },
  ]);
  broadcast("session_updated", { id });
  const item = await request(root, { title: "Revocation race" }, "POST", 201);
  const first = await add(item, await hit("跨会话", "beta"));
  await add(first.item, await hit("Second private synthetic document", id));
  const opened = Promise.withResolvers();
  const release = Promise.withResolvers();
  const original = files.open;
  files.open = async (...args) => {
    if (args[0] === fixtureFiles[id]) {
      opened.resolve();
      await release.promise;
    }
    return original(...args);
  };
  const response = fetch(base + "/api" + root + "/" + item.id + "/export?format=json");
  try {
    await Promise.race([
      opened.promise,
      delay(2000).then(() => assert.fail("Second stream was not read")),
    ]);
    await request("/work-memory/index/clear?sources=local", { confirm: true }, "POST", 202);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM wm_streams WHERE source='local'").get().n,
      0
    );
    release.resolve();
    const result = await response;
    assert.equal(result.status, 409);
    const rendered = await result.text();
    assert(
      !rendered.includes("跨会话继续事项") &&
        !rendered.includes("Second private synthetic document")
    );
  } finally {
    release.resolve();
    files.open = original;
  }
  await enroll("backfill", "?sources=local");
});

test("G2 review: a late reply cannot bypass rejection of the same turn", async () => {
  const id = "late-refusal";
  const text = "Reject this entire synthetic turn";
  seed(id, [records("turn-start", text)]);
  broadcast("session_updated", { id });
  const match = await hit(text, id);
  const item = await request(root, { title: "Refused turn" }, "POST", 201);
  const linked = await add(item, match);
  const route = root + "/" + item.id;
  const rejected = await request(route + "/decision", {
    version: linked.item.version,
    decision: "rejected",
    ids: [linked.evidence_id],
  });
  fs.appendFileSync(
    fixtureFiles[id],
    jsonl([records("late", "Late assistant reply", "assistant")])
  );
  broadcast("session_updated", { id });
  const candidates = await until(async () => {
    const page = await request("/work-memory/evidence-candidates/" + id);
    return page.hits.length === 2 && page.hits;
  });
  const opening = candidates.find((entry) => entry.role === "user");
  const error = await request(
    route + "/evidence",
    {
      version: rejected.version,
      anchor: opening,
    },
    "POST",
    409
  );
  assert.equal(error.error.code, "EXPLICIT_RESTORE_REQUIRED");
  const restored = await request(route + "/decision", {
    version: rejected.version,
    decision: "linked",
    ids: [linked.evidence_id],
  });
  await add(restored, opening);
});

test("G2 review: a metadata-only item cannot widen its source or provider on merge", async () => {
  const remote = await request(
    root + "?sources=src_phase2",
    {
      title: "Private remote title",
      projects: ["Remote-only project"],
      tags: ["Remote-only tag"],
    },
    "POST",
    201
  );
  const local = await request(root + "?sources=local", { title: "Local-only item" }, "POST", 201);
  const error = await request(
    root + "/" + remote.id + "/merge",
    {
      version: remote.version,
      target_id: local.id,
      target_version: local.version,
    },
    "POST",
    409
  );
  assert.equal(error.error.code, "ITEM_SCOPE_CONFLICT");
  const output = await request(root + "/" + local.id + "/export?format=json&sources=local");
  assert(!output.content.includes("Remote-only"));
  const multi = await request(
    root + "?sources=local,src_phase2",
    {
      title: "Two-source metadata",
    },
    "POST",
    201
  );
  await request(root + "/" + multi.id + "?sources=local", null, "GET", 404);
  assert(!(await request(root + "?sources=local")).items.some((item) => item.id === multi.id));
});

test("G2 review: 4105 refs remain navigable and correctable through bounded evidence pages", async () => {
  const id = "many-evidence-refs";
  seed(
    id,
    Array.from({ length: 5 }, (_, i) => [
      records("turn-" + i, "Synthetic high-volume opening " + i),
      ...Array.from({ length: 820 }, (_, j) =>
        records(i + "-reply-" + j, "Synthetic reply " + j, "assistant")
      ),
    ]).flat()
  );
  broadcast("session_updated", { id });
  let item = await request(root, { title: "Large evidence directory" }, "POST", 201);
  const attached = [];
  for (let i = 0; i < 5; i++) {
    const output = await add(item, await hit("Synthetic high-volume opening " + i, id));
    attached.push(output.evidence_id);
    item = output.item;
  }
  const route = root + "/" + item.id;
  const directory = await request(route);
  assert.equal(directory.timeline.length, 5);
  assert(directory.timeline.every((entry) => entry.messages.length === 4 && entry.next_ref === 4));
  const entry = directory.timeline[0];
  const page = await request(
    route +
      "?" +
      new URLSearchParams({
        evidence_id: entry.id,
        ref_offset: String(entry.next_ref),
      })
  );
  assert.equal(page.timeline.length, 1);
  assert.equal(page.timeline[0].messages.length, 12);
  assert.equal(page.timeline[0].next_ref, 16);
  assert.notEqual(page.timeline[0].messages[0].message_id, entry.messages[0].message_id);
  await request(route + "/export", null, "GET", 413);
  const split = await request(route + "/split", {
    version: item.version,
    ids: [attached[0]],
    title: "Large valid split",
  });
  assert.equal((await request(root + "/" + split.target.id)).timeline.length, 1);
});

test("G2 review: preview, download and handoff mask synthetic credentials including partial selections", async () => {
  const id = "redaction-fixture";
  const placeholder = "FixtureOnlyPlaceholder";
  const text = "Synthetic redaction text Bearer " + placeholder;
  seed(id, [records("sensitive", text), records("safe", "Independent public reply", "assistant")]);
  broadcast("session_updated", { id });
  const match = await hit("Synthetic redaction text", id);
  const item = await request(
    root,
    {
      title: "Bearer MetadataFixtureToken",
      objective: "password: example-fixture-only",
      projects: ["client_secret=fixture-project"],
      tags: ["Bearer FixtureTagToken"],
    },
    "POST",
    201
  );
  await add(item, match, [text.indexOf(placeholder) + 2, text.length]);
  const route = root + "/" + item.id + "/export";
  const preview = await request(route + "?preview=true&mode=handoff");
  assert.equal(preview.included, 1);
  assert.equal(preview.missing, 0);
  assert.equal(preview.redactions, 5);
  for (const options of ["format=md", "format=json", "format=md&mode=handoff"]) {
    const result = await request(route + "?" + options);
    assert(result.content.includes("[REDACTED]"));
    for (const hidden of [
      placeholder.slice(2),
      "MetadataFixtureToken",
      "example-fixture-only",
      "fixture-project",
      "FixtureTagToken",
    ])
      assert(!result.content.includes(hidden));
  }
  await request(route + "?redaction=original", null, "GET", 400);
  const original = await request(route + "?redaction=original&confirm_original=true&format=json");
  assert(
    original.content.includes(placeholder.slice(2)) && original.content.includes("fixture-project")
  );
});

function codexEvent(type, turnId) {
  return { type: "event_msg", timestamp: now, payload: { type, turn_id: turnId } };
}

function codexMessage(id, turnId, role, text) {
  return {
    type: "response_item",
    timestamp: now,
    payload: {
      type: "message",
      id,
      role,
      content: [{ type: role === "user" ? "input_text" : "output_text", text }],
      internal_chat_message_metadata_passthrough: {
        turn_id: turnId,
        content_item_kinds: role === "user" ? ["user.text"] : [],
      },
    },
  };
}

test("G2 review round 2: native Codex transitions independently bound incremental exports", async () => {
  const cases = [
    {
      id: "codex-lifecycle",
      next: [
        codexEvent("task_complete", "A"),
        codexEvent("task_started", "B"),
        { type: "turn_context", payload: { turn_id: "B" } },
      ],
      nextTurn: "B",
      incomplete: false,
    },
    {
      id: "codex-native-switch",
      next: [],
      nextTurn: "B",
      incomplete: true,
    },
    {
      id: "codex-event-switch",
      next: [codexEvent("agent_message", "B")],
      nextTurn: undefined,
      incomplete: true,
    },
    {
      id: "codex-filtered-user",
      next: [
        codexMessage(
          "filtered-user",
          undefined,
          "user",
          "# AGENTS.md instructions for a synthetic project"
        ),
      ],
      nextTurn: undefined,
      incomplete: true,
    },
  ];
  for (const { id, next, nextTurn, incomplete } of cases) {
    const prompt = "Synthetic Codex opening " + id;
    const aReply = "Reply attributable to turn A";
    const bReply = "Reply reserved for the next turn";
    seed(
      id,
      [
        { type: "session_meta", payload: { source: "cli" } },
        codexEvent("task_started", "A"),
        codexMessage("opening-a", "A", "user", prompt),
        codexMessage("reply-a", "A", "assistant", aReply),
      ],
      { provider: "codex" }
    );
    await enroll("backfill", "?sources=local&providers=codex");
    const prior = await hit(prompt, id);
    fs.appendFileSync(
      fixtureFiles[id],
      jsonl([...next, codexMessage("reply-b", nextTurn, "assistant", bReply)])
    );
    broadcast("session_updated", { id });
    const candidates = await until(async () => {
      const { hits } = await request("/work-memory/evidence-candidates/" + id);
      return hits.length === 3 && hits;
    });
    const item = await request(root, { title: id }, "POST", 201);
    const linked = await add(item, prior);
    const route = root + "/" + item.id;
    for (const mode of ["all", "handoff"]) {
      const { content } = await request(route + "/export?format=json&mode=" + mode);
      const [entry] = JSON.parse(content).evidence;
      assert.equal(entry.incomplete, incomplete);
      assert.deepEqual(
        entry.messages.map((m) => m.text),
        [prompt, aReply]
      );
      assert(!content.includes(bReply));
    }
    if (id === "codex-lifecycle") {
      const original = db
        .prepare("SELECT segment_id FROM wm_evidence WHERE id=?")
        .pluck()
        .get(linked.evidence_id);
      const unsafe = "legacy-codex-segment";
      const legacyItem = await request(root, { title: "Frozen legacy capture" }, "POST", 201);
      const unsafeId = "legacy-codex-evidence";
      db.prepare(
        `INSERT INTO wm_segments
        SELECT ?,turn_id,kind,'legacy-codex-fingerprint',0,0 FROM wm_segments WHERE id=?`
      ).run(unsafe, original);
      db.prepare(
        `INSERT INTO wm_segment_refs
        SELECT ?,ordinal,message_id,revision,start_offset,end_offset
        FROM wm_segment_refs WHERE segment_id=?`
      ).run(unsafe, original);
      db.prepare("INSERT INTO wm_segment_refs VALUES(?,2,?,?,NULL,NULL)").run(
        unsafe,
        candidates[0].message_id,
        candidates[0].revision
      );
      db.prepare("INSERT INTO wm_evidence VALUES(?,?,?,'linked',?)").run(
        unsafeId,
        legacyItem.id,
        unsafe,
        now
      );
      const view = await timeline(legacyItem);
      assert.deepEqual(view, [{ id: unsafeId, decision: "linked", status: "incomplete" }]);
      const safe = await add(legacyItem, prior);
      assert.notEqual(safe.evidence_id, unsafeId);
      const output = await request(root + "/" + legacyItem.id + "/export?format=json&mode=handoff");
      assert(!output.content.includes(bReply));
      assert.equal(
        JSON.parse(output.content).evidence.find((entry) => entry.id === unsafeId).status,
        "incomplete"
      );
    }
    const refused = await request(
      route + "/evidence",
      {
        version: linked.item.version,
        anchor: candidates[0],
      },
      "POST",
      409
    );
    assert.equal(refused.error.code, "incomplete");
  }
});

async function decision(item, evidence, state, status = 200) {
  return request(
    root + "/" + item.id + "/decision",
    {
      version: item.version,
      ids: [evidence],
      decision: state,
    },
    "POST",
    status
  );
}

async function timeline(item) {
  return (await request(root + "/" + item.id)).timeline;
}

async function undoLatest(item) {
  const route = root + "/" + item.id;
  const detail = await request(route);
  return request(route + "/undo", {
    version: item.version,
    change_id: detail.history[0].id,
  });
}

test("G2 review round 2: rejection suppresses already-linked snapshots and survives both merge directions", async () => {
  const id = "stable-refusal-round-2";
  const prompt = "Exercise the stable refusal domain";
  seed(id, [records("opening", prompt)]);
  broadcast("session_updated", { id });
  const opening = await hit(prompt, id);
  const main = await request(root, { title: "Two snapshots" }, "POST", 201);
  const first = await add(main, opening);
  const denied = [];
  const receivers = [];
  for (const suffix of ["forward", "reverse"]) {
    const item = await request(root, { title: "Denied " + suffix }, "POST", 201);
    const capture = await add(item, opening);
    denied.push(await decision(capture.item, capture.evidence_id, "rejected"));
    receivers.push(await request(root, { title: "Receiver " + suffix }, "POST", 201));
  }
  fs.appendFileSync(
    fixtureFiles[id],
    jsonl([records("late-reply", "Later reviewed reply", "assistant")])
  );
  broadcast("session_updated", { id });
  await until(
    async () => (await request("/work-memory/evidence-candidates/" + id)).hits.length === 2
  );
  const latest = await add(first.item, opening);
  assert.notEqual(latest.evidence_id, first.evidence_id);
  let rejected = await decision(latest.item, first.evidence_id, "rejected");
  let state = await timeline(rejected);
  assert.equal(state.find((row) => row.id === first.evidence_id).decision, "rejected");
  assert.equal(state.find((row) => row.id === latest.evidence_id).decision, "unlinked");
  assert.equal(
    (await decision(rejected, latest.evidence_id, "linked", 409)).error.code,
    "EXPLICIT_RESTORE_REQUIRED"
  );
  assert.equal(
    (await decision(rejected, first.evidence_id, "unlinked", 409)).error.code,
    "EXPLICIT_RESTORE_REQUIRED"
  );
  await request(
    root + "/" + rejected.id + "/move",
    {
      version: rejected.version,
      ids: [latest.evidence_id],
      target_id: receivers[0].id,
      target_version: receivers[0].version,
    },
    "POST",
    400
  );
  let reversed = await undoLatest(rejected);
  assert((await timeline(reversed)).every((row) => row.decision === "linked"));
  rejected = await decision(reversed, first.evidence_id, "rejected");
  const restored = await decision(rejected, first.evidence_id, "linked");
  state = await timeline(restored);
  assert.equal(state.find((row) => row.id === latest.evidence_id).decision, "unlinked");
  assert.equal(state.find((row) => row.id === first.evidence_id).decision, "linked");
  reversed = await undoLatest(restored);
  assert(!(await timeline(reversed)).some((row) => row.decision === "linked"));

  for (const i of [0, 1]) {
    const linked = await add(receivers[i], opening);
    await request(
      root + "/" + linked.item.id + "/move",
      {
        version: linked.item.version,
        target_id: denied[i].id,
        target_version: denied[i].version,
        ids: [linked.evidence_id],
      },
      "POST",
      409
    );
    const [source, target] = i === 0 ? [denied[i], linked.item] : [linked.item, denied[i]];
    const merged = await request(root + "/" + source.id + "/merge", {
      version: source.version,
      target_id: target.id,
      target_version: target.version,
    });
    const mergedView = await timeline(merged.target);
    assert(mergedView.some((row) => row.decision === "rejected"));
    assert(!mergedView.some((row) => row.decision === "linked"));
    assert.equal(
      JSON.parse((await request(root + "/" + target.id + "/export?format=json")).content).evidence
        .length,
      0
    );
    await undoLatest(merged.target);
    assert((await timeline(linked.item)).some((row) => row.decision === "linked"));
    assert((await timeline(denied[i])).some((row) => row.decision === "rejected"));
  }
});

test("G2 review round 2: selection rejection uses the stable message and exact range", async () => {
  const id = "selection-refusal-round-2";
  seed(id, [records("stable-selection", "Same test before revision")]);
  broadcast("session_updated", { id });
  const match = await hit("Same test before", id);
  const item = await request(root, { title: "Stable selection" }, "POST", 201);
  const first = await add(item, match, [0, 4]);
  fs.writeFileSync(
    fixtureFiles[id],
    jsonl([records("stable-selection", "Same test after revision")])
  );
  broadcast("session_updated", { id });
  const fresh = await hit("Same test after", id);
  assert.equal(fresh.message_id, match.message_id);
  assert.notEqual(fresh.revision, match.revision);
  const revised = await add(first.item, fresh, [0, 4]);
  const other = await add(revised.item, fresh, [5, 9]);
  const rejected = await decision(other.item, first.evidence_id, "rejected");
  const state = await timeline(rejected);
  assert.equal(state.find((row) => row.id === revised.evidence_id).decision, "unlinked");
  assert.equal(state.find((row) => row.id === other.evidence_id).decision, "linked");
  assert.equal(
    (await decision(rejected, revised.evidence_id, "linked", 409)).error.code,
    "EXPLICIT_RESTORE_REQUIRED"
  );
});

test("G2 review round 2: schema 3 upgrade holds old Codex turns and repairs conflicting links", () => {
  const legacy = new db.constructor(":memory:");
  try {
    legacy.exec(`
      CREATE TABLE wm_item_schema(version INTEGER PRIMARY KEY);
      INSERT INTO wm_item_schema VALUES(1),(2),(3);
      CREATE TABLE wm_streams(id INTEGER PRIMARY KEY,provider TEXT,has_boundaries INTEGER);
      INSERT INTO wm_streams VALUES(1,'codex',1),(2,'claude',1);
      CREATE TABLE wm_turn_boundaries(stream_id INTEGER,generation INTEGER,line INTEGER,kind TEXT);
      INSERT INTO wm_turn_boundaries VALUES(1,2,4,'opening'),(2,2,4,'opening');
      CREATE TABLE wm_read_generation(id INTEGER PRIMARY KEY,generation INTEGER);
      INSERT INTO wm_read_generation VALUES(1,9);
      CREATE TABLE wm_turns(id TEXT,session_id TEXT,source TEXT,provider TEXT,epoch INTEGER,
        session_started TEXT,agent_id TEXT,run_id TEXT,opening_id TEXT);
      INSERT INTO wm_turns VALUES
        ('codex-turn','fixture-1','local','codex',0,'now','main','','turn-opener'),
        ('claude-turn','fixture-2','local','claude',0,'now','main','','another'),
        ('other-epoch','fixture-1','local','codex',1,'now','main','','turn-opener');
      CREATE TABLE wm_segments(id TEXT,turn_id TEXT,kind TEXT,boundary_verified INTEGER);
      INSERT INTO wm_segments VALUES
        ('old','codex-turn','turn',1),('unsafe','codex-turn','turn',1),
        ('span','codex-turn','selection',1),('other','claude-turn','turn',1),
        ('new-era','other-epoch','turn',1);
      CREATE TABLE wm_segment_refs(segment_id TEXT,ordinal INTEGER,message_id TEXT,
        start_offset INTEGER,end_offset INTEGER);
      INSERT INTO wm_segment_refs VALUES
        ('old',0,'turn-opener',NULL,NULL),('unsafe',0,'turn-opener',NULL,NULL),
        ('unsafe',1,'next-turn-body',NULL,NULL),('span',0,'turn-opener',1,2),
        ('other',0,'another',NULL,NULL),('new-era',0,'turn-opener',NULL,NULL);
      CREATE TABLE wm_evidence(item_id TEXT,segment_id TEXT,decision TEXT);
      INSERT INTO wm_evidence VALUES
        ('one','old','rejected'),('one','unsafe','linked'),
        ('one','span','linked'),('one','other','linked'),('one','new-era','linked'),
        ('two','unsafe','linked');
    `);
    migrateWorkItems(legacy);
    migrateWorkItems(legacy);
    assert.deepEqual(
      legacy.prepare("SELECT version FROM wm_item_schema ORDER BY version").pluck().all(),
      [1, 2, 3, 4]
    );
    assert.deepEqual(
      legacy.prepare("SELECT has_boundaries FROM wm_streams ORDER BY id").pluck().all(),
      [0, 1]
    );
    assert.equal(legacy.prepare("SELECT generation FROM wm_read_generation").pluck().get(), 10);
    assert.deepEqual(
      legacy.prepare("SELECT boundary_verified FROM wm_segments ORDER BY rowid").pluck().all(),
      [0, 0, 1, 1, 0]
    );
    const decisions = legacy
      .prepare("SELECT decision FROM wm_evidence ORDER BY rowid")
      .pluck()
      .all();
    assert.deepEqual(decisions, ["rejected", "unlinked", "linked", "linked", "linked", "linked"]);
    assert.equal(
      legacy
        .prepare("SELECT message_id FROM wm_segment_refs WHERE segment_id='unsafe' AND ordinal=1")
        .pluck()
        .get(),
      "next-turn-body"
    );
    assert.equal(legacy.pragma("integrity_check", { simple: true }), "ok");
  } finally {
    legacy.close();
  }
});
