/**
 * @file Synthetic Work Memory analysis regressions through the dashboard and adapter boundaries.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const policy = require("../lib/work-memory/analysis-policy");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-analysis-"));
process.env.DASHBOARD_DB_PATH = path.join(dir, "analysis.db");
process.env.DASHBOARD_DATA_DIR = dir;
process.env.CLAUDE_CONFIG_DIR = path.join(dir, "claude");
process.env.CODEX_HOME = path.join(dir, "codex");
const { db } = require("../db");
const { createApp } = require("../index");
const { broadcast } = require("../websocket");
const root = "/api/work-memory";
let server;
let base;
const stamp = "2026-02-10T09:00:00Z";
const message = (uuid, text, type = "user") => ({
  uuid,
  type,
  timestamp: stamp,
  message: { content: text },
});
const lines = (rows) => rows.map((row) => JSON.stringify(row) + "\n").join("");

function seed(id, rows, metadata) {
  const file = path.join(dir, id + ".jsonl");
  fs.writeFileSync(file, lines(rows));
  db.prepare(
    "INSERT INTO sessions(id,source,provider,cwd,transcript_path,metadata) VALUES (?,'local','claude',?,?,?)"
  ).run(id, "/synthetic/" + id, file, metadata ? JSON.stringify(metadata) : null);
  return file;
}

async function api(route, body, expected = 200) {
  const res = await fetch(
    base + root + route,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}
  );
  const result = await res.json();
  assert.equal(res.status, expected, JSON.stringify(result));
  return result;
}

async function until(fn) {
  for (let i = 0; i < 160; i++) {
    const value = await fn();
    if (value) return value;
    await wait(50);
  }
  assert.fail("Analysis condition timed out");
}

async function authorization() {
  const plan = await api("/index/authorization/backfill");
  await api("/index/backfill", { confirm: true, receipt: plan.receipt }, 202);
}

async function configure(model, daily_limit = 80) {
  const plan = await api("/analysis/preview");
  return api("/analysis/configure", {
    confirm: true,
    receipt: plan.receipt,
    daily_limit,
    batch_limit: 12,
    model,
  });
}

async function idle() {
  return until(async () => {
    const status = await api("/analysis");
    return (
      status.mode === "incremental" &&
      !status.counts.queued &&
      !status.counts.running &&
      !status.counts.retry &&
      status
    );
  });
}

before(async () => {
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("analysis defaults off and rejects invented IDs, ranges, commands, and confidence", async () => {
  const output = await api("/analysis");
  assert.equal(output.state, "off");
  assert.equal(output.used, 0);
  const empty = await api("/analysis/reviews");
  assert.deepEqual(empty.reviews, []);
  const input = {
    text: "WK-301",
    prior: "",
    origin: "human",
    complete: true,
    segment: { id: "known/0:6", span: [0, 6] },
    candidates: [{ id: "known", score: 0.99, reason: "explicit_reference" }],
  };
  const valid = await policy.localModel("local-rules-v1").classify(input);
  assert(policy.canAutoLink(policy.validateOutput(valid, input), input));
  for (const attack of [
    { ...valid, candidate_item_id: "invented" },
    { ...valid, span: [0, 7] },
    { ...valid, evidence_refs: ["invented"] },
    { ...valid, confidence: Infinity },
    { ...valid, execute: "curl https://fixture.invalid" },
    { ...valid, reason: "Bearer SyntheticCredential" },
  ])
    assert.throws(() => policy.validateOutput(attack, input), /INVALID_MODEL_OUTPUT/);
  assert(!policy.canAutoLink({ ...valid, conflicts: ["context"] }, input));
  assert(!policy.canAutoLink(valid, { ...input, complete: false }));
  assert(!policy.safeText("Bearer ThisSyntheticCredential").includes("ThisSyntheticCredential"));
});

test("opted-in HTTP analysis separates multi-intents, handles late replies and respects paused budgets", async () => {
  const id = "analysis-http";
  const file = seed(id, [
    message("one", "请完成 WK-301 dashboard scope; 处理 WK-302 Orca duplicate invoice"),
    message("reply", "Generated scoped answer", "assistant"),
    message("two", "继续昨天那个"),
  ]);
  seed("analysis-bot", [message("bot", "healthy")], { bot_run_id: "fixture-bot" });
  const a = await api("/items", { title: "WK-301 Dashboard scope", objective: "首页范围" }, 201);
  const b = await api(
    "/items",
    { title: "WK-302 Orca duplicate invoice", objective: "避免重复费用" },
    201
  );
  await authorization();
  await until(async () => (await api("/search?q=WK-301")).hits.length);
  await api(
    "/analysis/configure",
    { confirm: true, receipt: "stale", daily_limit: 80, batch_limit: 12, model: "local-rules-v1" },
    409
  );
  const verifiedPreview = await api("/analysis/preview");
  for (const confirm of ["false", "true", false, 1, null, [], {}]) {
    await api(
      "/analysis/configure",
      {
        confirm,
        receipt: verifiedPreview.receipt,
        daily_limit: 80,
        batch_limit: 12,
        model: "local-rules-v1",
      },
      400
    );
  }
  assert.equal((await api("/analysis")).state, "off");
  assert.equal((await api("/analysis")).used, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wm_ai_item_fts").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wm_ai_grants").get().n, 0);
  assert.equal((await api("/items/" + a.id)).timeline.length, 0);
  await configure("local-rules-v1");
  assert(db.prepare("SELECT COUNT(*) AS n FROM wm_ai_item_fts").get().n >= 2);
  await idle();
  const at = async (item) => api("/items/" + item.id);
  const av = await at(a),
    bv = await at(b);
  assert.equal(av.timeline.length, 1);
  assert.equal(bv.timeline.length, 1);
  assert.equal(av.timeline[0].messages[0].text, "请完成 WK-301 dashboard scope");
  assert.equal(bv.timeline[0].messages[0].text, "处理 WK-302 Orca duplicate invoice");
  assert(!JSON.stringify(av).includes("WK-302"));
  const settled = await api("/analysis");
  assert(settled.used > 0);
  for (let i = 0; i < 3; i++) {
    broadcast("session_updated", { id });
    await wait(800);
  }
  assert.equal((await api("/analysis")).used, settled.used);
  await api("/analysis/control/pause", { confirm: true });
  fs.appendFileSync(file, lines([message("three", "请完成 WK-301 dashboard scope")]));
  broadcast("session_updated", { id });
  await until(async () => (await api("/search?q=WK-301")).hits.length >= 2);
  await wait(850);
  assert.equal((await api("/analysis")).used, settled.used);
  await api("/analysis/control/resume", { confirm: true });
  await until(async () => (await api("/analysis")).used > settled.used);
  await idle();
  assert((await at(a)).timeline.length >= 2);
  await api("/analysis/control/cancel", { confirm: true });
});

test("manual review and persisted rejection are scoped and never reused after clear", async () => {
  const id = "review-reject";
  seed(id, [
    message("one", "需要协作处理 RV-401 parser regression"),
    message("two", "需要协作处理 RV-401 parser regression 的后续工作"),
    message("three", "A new synthetic request about sorting unrelated black-box inventory records"),
  ]);
  const item = await api("/items", { title: "RV-401 parser regression" }, 201);
  broadcast("session_updated", { id });
  await until(async () => (await api("/search?q=RV-401")).hits.length === 2);
  await configure("local-review-v1");
  const entries = await until(async () => {
    const page = await api("/analysis/reviews");
    const result = page.reviews.filter(
      (entry) => entry.evidence.session_id === id && entry.state === "pending"
    );
    return result.length === 3 && result;
  });
  const novel = entries.find((entry) => entry.reason === "new_intent");
  assert(novel);
  const [reject, accept] = entries.filter((entry) => entry.id !== novel.id);
  const out = await api("/analysis/reviews/" + reject.id, {
    action: "reject",
    version: reject.version,
  });
  assert.equal(out.status, "rejected");
  await api(
    "/analysis/reviews/" + reject.id,
    { action: "accept", version: reject.version, item_id: item.id },
    409
  );
  assert.equal(
    (
      await api("/analysis/reviews/" + accept.id, {
        action: "accept",
        version: accept.version,
        item_id: item.id,
      })
    ).status,
    "accepted"
  );
  assert.equal((await api("/items/" + item.id)).timeline.length, 1);
  const created = await api("/analysis/reviews/" + novel.id, {
    action: "create",
    version: novel.version,
    title: "Manual synthetic initiative",
  });
  assert.equal(created.status, "accepted");
  assert.equal(
    db.prepare("SELECT item_id FROM wm_ai_review WHERE id=?").get(novel.id).item_id,
    created.item_id
  );
  const facts = await api("/analysis/summary/" + created.item_id);
  assert.equal(facts.facts.length, 1);
  assert(facts.facts[0].location.source_identity);
  assert.equal(facts.facts[0].location.session_id, id);
  const hidden = await api("/analysis/reviews?providers=codex");
  assert(!hidden.reviews.some((entry) => entry.evidence.session_id === id));
  await api("/index/clear?sources=local", { confirm: true }, 202);
  assert.equal((await api("/analysis/reviews")).reviews.length, 0);
  assert.equal((await api("/items/" + item.id)).timeline[0].status, "unavailable");
});

test("fixed synthetic holdout measures conservative classification across 30 goals", async (t) => {
  const fixture = Array.from({ length: 30 }, (_, i) => ({
    id: "item-" + i,
    title: "RV-" + (700 + i) + " 深链迁移模块 " + i,
    objective: "history anchor migration",
  }));
  const samples = [];
  for (let i = 0; i < fixture.length; i++) {
    const issue = "RV-" + (700 + i),
      paired = "RV-" + (700 + ((i + 1) % 30));
    const forms = [
      ["麻烦跟进 " + issue + " 的回放细节", ""],
      ["Fix " + issue + " after snapshot rotation", ""],
      ["关于 " + issue + "，检查分页和emoji", ""],
      ["Continue", issue + " carries the exact target"],
      ["第二个方案", issue + " 的前轮讨论"],
      ["新增重试状态 " + issue, ""],
      ["先对照 " + issue + " 的审计日志", ""],
      ["Repair " + issue + " transcript decode", ""],
    ];
    for (const [text, prior] of forms) samples.push({ text, prior, expected: fixture[i].id });
    samples.push({ text: "同时核对 " + issue + " 和 " + paired, prior: "", expected: null });
    samples.push({ text: "继续昨天那个", prior: "", expected: null });
    samples.push({ text: "看看历史引用恢复错误", prior: "", expected: null });
  }
  let correct = 0,
    automatic = 0,
    recalled = 0,
    clear = 0,
    short = 0,
    shortCorrect = 0;
  for (const sample of samples) {
    const candidates = fixture
      .map((item) => ({ id: item.id, ...policy.score(sample.text, sample.prior, item) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, 10);
    const input = {
      ...sample,
      origin: "human",
      complete: true,
      candidates,
      segment: { id: "synthetic-holdout", span: null },
    };
    const output = policy.validateOutput(
      await policy.localModel("local-rules-v1").classify(input),
      input
    );
    if (sample.expected) {
      clear++;
      if (candidates.some((item) => item.id === sample.expected)) recalled++;
    }
    if (sample.prior) short++;
    if (policy.canAutoLink(output, input)) {
      automatic++;
      if (output.candidate_item_id === sample.expected) {
        correct++;
        if (sample.prior) shortCorrect++;
      }
    }
  }
  const metrics = {
    rounds: samples.length,
    goals: fixture.length,
    automatic,
    precision: correct / automatic,
    recallAt10: recalled / clear,
    coverage: correct / clear,
    shortAccuracy: shortCorrect / short,
  };
  t.diagnostic(JSON.stringify(metrics));
  assert(
    samples.length >= 300 &&
      metrics.precision >= 0.95 &&
      metrics.recallAt10 >= 0.9 &&
      metrics.coverage >= 0.6 &&
      metrics.shortAccuracy >= 0.9
  );
});

test("100 routine Bot runs stay unclassified while a verified dispatch groups failure and recovery", async () => {
  const model = policy.localModel("local-rules-v1");
  const base = {
    origin: "bot",
    complete: true,
    prior: "",
    segment: { id: "run-fragment", span: null },
  };
  for (let i = 0; i < 100; i++) {
    const input = { ...base, text: "Scheduled health check " + i + " is healthy", candidates: [] };
    const output = policy.validateOutput(await model.classify(input), input);
    assert.equal(output.decision, "skip");
  }
  for (const text of ["Task failed", "Task failed again", "Task failed again", "已恢复"]) {
    const input = {
      ...base,
      text,
      candidates: [{ id: "same-incident", score: 0.99, reason: "trusted_dispatch" }],
    };
    const output = policy.validateOutput(await model.classify(input), input);
    assert(policy.canAutoLink(output, input));
    assert.equal(output.candidate_item_id, "same-incident");
  }
  const ambiguous = { ...base, origin: "human", text: "继续昨天那个", candidates: [] };
  const output = policy.validateOutput(await model.classify(ambiguous), ambiguous);
  assert.equal(output.decision, "review");
  assert.equal(output.candidate_item_id, null);
});
