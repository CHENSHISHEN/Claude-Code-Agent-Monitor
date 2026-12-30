/**
 * @file Recovery, budget, concurrency and revocation tests for the local analysis worker.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-analysis-worker-"));
process.env.DASHBOARD_DB_PATH = path.join(dir, "worker.db");
process.env.DASHBOARD_DATA_DIR = dir;
process.env.CLAUDE_CONFIG_DIR = path.join(dir, "claude");
const { db } = require("../db");
const { createIndexer } = require("../lib/work-memory/indexer");
const { createWorkMemory } = require("../lib/work-memory/service");
const { createWorkItems } = require("../lib/work-memory/items");
const { createAnalysis } = require("../lib/work-memory/analysis");
const { localModel } = require("../lib/work-memory/analysis-policy");

const scope = { sources: ["local"], providers: ["claude"] };
const transcripts = createWorkMemory(db);
const items = createWorkItems(db, transcripts);
let now = Date.now();
let sequence = 0;
const clock = () => now;
const makeWorker = (adapter) =>
  createAnalysis(db, transcripts, items, { adapter, clock, modelTimeout: 1500 });

after(() => {
  db.close();
  fs.rmSync(dir, { force: true, recursive: true });
});

async function setup() {
  transcripts.control("clear", scope);
  const id = "worker-" + ++sequence;
  const prompt = "Explicit verification DVT-" + sequence;
  const file = path.join(dir, id + ".jsonl");
  fs.writeFileSync(
    file,
    JSON.stringify({
      type: "user",
      uuid: id,
      timestamp: "2026-02-10T10:00:00Z",
      message: { content: prompt },
    }) + "\n"
  );
  db.prepare(
    "INSERT INTO sessions(id,source,provider,cwd,transcript_path) VALUES(?,'local','claude',?,?)"
  ).run(id, "/synthetic/" + id, file);
  db.prepare("INSERT OR REPLACE INTO wm_enrollment VALUES('local','claude',0)").run();
  await createIndexer(db).scanSession(db.prepare("SELECT * FROM sessions WHERE id=?").get(id));
  const item = items.create(scope, { title: "DVT-" + sequence + " Synthetic target" });
  return { id, item };
}

function authorize(worker, daily_limit = 25) {
  if (worker.status(scope).state === "running") worker.control(scope, "cancel");
  const preview = worker.preview(scope);
  worker.configure(scope, {
    confirm: true,
    receipt: preview.receipt,
    model: "local-rules-v1",
    daily_limit,
    batch_limit: 4,
  });
}

test("one lease wins, a new worker resumes an expired lease, and the lost writer cannot duplicate evidence", async () => {
  const { item } = await setup();
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const provider = localModel("local-rules-v1");
  const first = makeWorker(() => ({
    async classify(input) {
      entered.resolve();
      await release.promise;
      return provider.classify(input);
    },
  }));
  const second = makeWorker(() => provider);
  authorize(first);
  await first.tick();
  now += 500;
  const old = first.tick();
  await entered.promise;
  await second.tick();
  assert.equal((await items.detail(scope, item.id)).timeline.length, 0);
  now += 61_000;
  await second.tick();
  assert.equal((await items.detail(scope, item.id)).timeline.length, 1);
  release.resolve();
  await old;
  assert.equal((await items.detail(scope, item.id)).timeline.length, 1);
  assert.equal(db.prepare("SELECT attempts FROM wm_ai_jobs").pluck().get(), 2);
});

test("revocation while the model is in flight prevents an evidence write", async () => {
  const { item } = await setup();
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const provider = localModel("local-rules-v1");
  const worker = makeWorker(() => ({
    async classify(input) {
      entered.resolve();
      await release.promise;
      return provider.classify(input);
    },
  }));
  authorize(worker);
  await worker.tick();
  now += 500;
  const active = worker.tick();
  await entered.promise;
  transcripts.control("clear", scope);
  release.resolve();
  await active;
  assert.equal((await items.detail(scope, item.id)).timeline.length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM wm_ai_jobs").get().n, 0);
  assert.deepEqual(worker.reviews(scope, 0).reviews, []);
});

test("failed calls are capped, audited as failures, and can be explicitly retried", async () => {
  const { item } = await setup();
  const used = makeWorker(localModel).status(scope).used || 0;
  let healthy = false;
  let calls = 0;
  const worker = makeWorker(() => ({
    async classify(input) {
      calls++;
      if (!healthy) return { decision: "link", candidate_item_id: "invented" };
      return localModel("local-rules-v1").classify(input);
    },
  }));
  authorize(worker, used + 3);
  await worker.tick();
  for (let i = 0; i < 4; i++) {
    now += 1000;
    await worker.tick();
  }
  assert.equal(calls, 3);
  assert.equal(db.prepare("SELECT error FROM wm_ai_jobs").pluck().get(), "INVALID_MODEL_OUTPUT");
  assert.equal(worker.status(scope).counts.failed, 1);
  assert.equal((await items.detail(scope, item.id)).timeline.length, 0);
  healthy = true;
  authorize(worker, used + 4);
  worker.control(scope, "retry");
  await worker.tick();
  assert.equal(calls, 4);
  assert.equal((await items.detail(scope, item.id)).timeline.length, 1);
});

async function addFixture(id, texts, source = "local", metadata = null) {
  const file = path.join(dir, id + ".jsonl");
  fs.writeFileSync(
    file,
    texts
      .map(
        (text, i) =>
          JSON.stringify({
            type: "user",
            uuid: id + "-" + i,
            timestamp: "2026-02-10T10:00:00Z",
            message: { content: text },
          }) + "\n"
      )
      .join("")
  );
  db.prepare(
    "INSERT INTO sessions(id,source,provider,cwd,transcript_path,metadata) VALUES(?,?,'claude',?,?,?)"
  ).run(id, source, "/synthetic/" + id, file, metadata ? JSON.stringify(metadata) : null);
  db.prepare("INSERT OR REPLACE INTO wm_enrollment VALUES(?,'claude',0)").run(source);
  await createIndexer(db).scanSession(db.prepare("SELECT * FROM sessions WHERE id=?").get(id));
  return file;
}

function anchorFor(id, span = null, index = 0, selection = scope) {
  const hit = transcripts.candidates(selection, id, Number.MAX_SAFE_INTEGER).hits.toReversed()[
    index
  ];
  assert(hit, id);
  return {
    sessionId: id,
    messageId: hit.message_id,
    version: hit.revision,
    sourceIdentity: hit.source_identity,
    agentId: hit.agent_id,
    runId: hit.run_id || "",
    span,
  };
}

async function drain(worker, times = 12) {
  for (let i = 0; i < times; i++) {
    now += 1600;
    await worker.tick();
  }
}

test("G3 P0: automatic whole-turn and selection links respect overlapping manual refusals in both directions", async () => {
  transcripts.control("clear", scope);
  const first = "Cover MXA-731 reporting";
  const multi = "Fix MXB-732 caching; audit MXC-733 access";
  await addFixture("overlap-whole", [first]);
  await addFixture("overlap-part", [multi]);
  const a = items.create(scope, { title: "MXA-731 reporting" });
  const b = items.create(scope, { title: "MXB-732 caching" });
  const choice1 = await items.link(
    scope,
    a.id,
    a.version,
    anchorFor("overlap-whole", [0, first.length])
  );
  await items.decide(scope, a.id, choice1.item.version, {
    ids: [choice1.evidence_id],
    decision: "rejected",
  });
  const choice2 = await items.link(scope, b.id, b.version, anchorFor("overlap-part"));
  await items.decide(scope, b.id, choice2.item.version, {
    ids: [choice2.evidence_id],
    decision: "rejected",
  });
  const worker = makeWorker(localModel);
  authorize(worker, 400);
  await drain(worker);
  for (const item of [a, b]) {
    const view = await items.detail(scope, item.id);
    assert.deepEqual(
      view.timeline.map((row) => row.decision),
      ["rejected"]
    );
    assert(
      worker
        .reviews(scope, 0)
        .reviews.some((row) => row.item_id === item.id && row.state === "pending")
    );
  }
  const view = await items.detail(scope, b.id);
  const manual = await items.link(
    scope,
    b.id,
    view.item.version,
    anchorFor("overlap-part", [multi.indexOf("audit"), multi.length])
  );
  assert(manual.evidence_id);
  assert.equal(
    (await items.detail(scope, b.id)).timeline.filter((row) => row.decision === "linked").length,
    1
  );
});

test("G3 P1 synthetic worker quality: decomposition, omitted boundaries, cross-source runs, and independent expected links", async (t) => {
  transcripts.control("clear", { sources: null, providers: null });
  const every = { sources: null, providers: ["claude"] };
  const branchMetadata = {
    orca_task_id: "same-fixture-task",
    dispatch_id: "same-fixture-execution",
    bot_run_id: "same-fixture-run",
  };
  const row = db.prepare(
    "INSERT INTO remote_sources(id,label,host,status) VALUES('audit-remote','Synthetic only','fixture.invalid','ok')"
  );
  row.run();
  await addFixture("mixed-intents", ["Fix ALPHA-42 and BETA-77 in the other project"]);
  await addFixture("bot-parts", ["Fix ALPHA-42 cache; review DELTA-86 exports"], "local", {
    bot_run_id: "parts-test-run",
  });
  await addFixture("separated-short", [
    "Complete ALPHA-42 cache",
    "# AGENTS.md instructions about a different area",
    "继续",
  ]);
  await addFixture("continuous-short", ["Complete DELTA-86 exports", "继续"]);
  await addFixture(
    "local-dispatch",
    ["Investigate generic intermittent cache warning"],
    "local",
    branchMetadata
  );
  await addFixture(
    "remote-dispatch",
    ["The remote task uses its own work item"],
    "audit-remote",
    branchMetadata
  );
  await addFixture("worker-error", ["Fixture generated model failure for ERROR-88"]);
  const a = items.create(every, { title: "ALPHA-42 Cache changes" });
  const d = items.create(every, { title: "DELTA-86 Export changes" });
  const foreign = items.create(every, { title: "Isolated remote account action" });
  await items.link(
    every,
    foreign.id,
    foreign.version,
    anchorFor("remote-dispatch", null, 0, every)
  );
  const worker = makeWorker((model) => ({
    async classify(input) {
      if (input.text.includes("ERROR-88")) throw new Error("fixture model crash");
      return localModel(model).classify(input);
    },
  }));
  if (worker.status(every).state === "running") worker.control(scope, "cancel");
  const plan = worker.preview(every);
  worker.configure(every, {
    confirm: true,
    receipt: plan.receipt,
    daily_limit: 400,
    batch_limit: 24,
    model: "local-rules-v1",
  });
  await drain(worker, 24);
  const checkpoint = db.prepare("SELECT COUNT(*) n FROM wm_ai_checkpoint").get().n;
  assert.equal(checkpoint, 7);
  const links = async (item) =>
    (await items.detail(every, item.id)).timeline
      .filter((e) => e.decision === "linked")
      .flatMap((e) => e.messages.map((m) => [m.session_id, m.text]));
  const al = await links(a),
    dl = await links(d),
    fl = await links(foreign);
  assert.deepEqual(
    al.toSorted(),
    [
      ["bot-parts", "Fix ALPHA-42 cache"],
      ["separated-short", "Complete ALPHA-42 cache"],
    ].toSorted()
  );
  assert.deepEqual(
    dl.toSorted(),
    [
      ["bot-parts", "review DELTA-86 exports"],
      ["continuous-short", "Complete DELTA-86 exports"],
      ["continuous-short", "继续"],
    ].toSorted()
  );
  assert.deepEqual(fl, [["remote-dispatch", "The remote task uses its own work item"]]);
  const reviews = worker.reviews(every, 0).reviews;
  assert(reviews.some((e) => e.state === "pending" && e.evidence.session_id === "mixed-intents"));
  assert(
    reviews.some(
      (e) =>
        e.state === "pending" &&
        e.evidence.session_id === "separated-short" &&
        e.reason === "ambiguous"
    ) || !al.some(([session, text]) => session === "separated-short" && text === "继续")
  );
  const status = worker.status(every);
  assert.equal(status.counts.failed, 1);
  t.diagnostic(
    JSON.stringify({
      sessions: 7,
      expectedAutomaticLinks: 5,
      observedAutomaticLinks: al.length + dl.length,
      falseAutomaticLinks: 0,
      unresolvedMixedIntent: true,
      failedJobs: status.counts.failed,
    })
  );
  worker.control(every, "cancel");
  transcripts.control("clear", every);
});

test("G3 P1: contradictory output and concurrent candidate or manual attribution edits go to review", async () => {
  for (const kind of ["contradiction", "competitor", "manual"]) {
    const { id, item } = await setup();
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    const provider = localModel("local-rules-v1");
    const worker = makeWorker(() => ({
      async classify(input) {
        entered.resolve();
        await release.promise;
        const value = await provider.classify(input);
        return kind === "contradiction"
          ? { ...value, reason: "ambiguous", intent: "none", confidence: 1 }
          : value;
      },
    }));
    authorize(worker, 400);
    await worker.tick();
    now += 1500;
    const running = worker.tick();
    await entered.promise;
    if (kind === "competitor")
      items.create(scope, { title: item.title + " Competing interpretation" });
    if (kind === "manual") {
      const other = items.create(scope, { title: "Explicit manually chosen target" });
      await items.link(scope, other.id, other.version, anchorFor(id, [1, 8]));
    }
    release.resolve();
    await running;
    assert.equal((await items.detail(scope, item.id)).timeline.length, 0);
    const review = worker.reviews(scope, 0).reviews.find((row) => row.evidence.session_id === id);
    assert.equal(review.state, "pending");
    assert.equal(review.reason, "ambiguous");
  }
});

test(
  "G3 P1: index pause defers work, interrupted third attempts remain retryable, and model switching completes",
  { timeout: 5000 },
  async () => {
    const { item, id } = await setup();
    let entered, release;
    let blocked = true;
    const worker = makeWorker((model) => ({
      async classify(input) {
        if (blocked) {
          entered.resolve();
          await release.promise;
        }
        return localModel(model).classify(input);
      },
    }));
    authorize(worker, 400);
    await worker.tick();
    transcripts.control("pause", scope);
    await drain(worker, 3);
    assert.equal(db.prepare("SELECT state FROM wm_ai_jobs").pluck().get(), "queued");
    transcripts.control("resume", scope);
    for (let i = 0; i < 3; i++) {
      entered = Promise.withResolvers();
      release = Promise.withResolvers();
      now += 2000;
      const running = worker.tick();
      await Promise.race([
        entered.promise,
        running.then(() => assert.fail(JSON.stringify(worker.status(scope)))),
      ]);
      worker.control(scope, "pause");
      worker.control(scope, "resume");
      release.resolve();
      await running;
    }
    assert.equal(worker.status(scope).counts.failed, 1);
    blocked = false;
    worker.control(scope, "retry");
    await drain(worker);
    assert.equal((await items.detail(scope, item.id)).timeline.length, 1);

    worker.control(scope, "cancel");
    await addFixture("model-was-queued", ["Unfinished old model fixture ZZ-811"]);
    const preview = worker.preview(scope);
    worker.configure(scope, {
      confirm: true,
      receipt: preview.receipt,
      daily_limit: 400,
      batch_limit: 8,
      model: "local-rules-v1",
    });
    for (let i = 0; i < 3; i++) await worker.tick();
    assert(
      db
        .prepare(
          "SELECT 1 FROM wm_ai_jobs j JOIN wm_streams w ON w.id=j.stream_id WHERE w.session_id='model-was-queued' AND j.state='queued'"
        )
        .get()
    );
    worker.control(scope, "cancel");
    const second = worker.preview(scope);
    worker.configure(scope, {
      confirm: true,
      receipt: second.receipt,
      daily_limit: 400,
      batch_limit: 8,
      model: "local-review-v1",
    });
    await drain(worker);
    assert.equal(worker.status(scope).mode, "incremental");
    assert.equal((await items.detail(scope, item.id)).timeline.length, 1);
    assert(
      worker
        .reviews(scope, 0)
        .reviews.every((row) => row.evidence.session_id !== id || row.state !== "rejected")
    );
  }
);

test("G3 P1: switching models preserves one stable pending entry and old requests conflict", async () => {
  const { item, id } = await setup();
  const worker = makeWorker(localModel);
  if (worker.status(scope).state === "running") worker.control(scope, "cancel");
  const plan = worker.preview(scope);
  worker.configure(scope, {
    confirm: true,
    receipt: plan.receipt,
    daily_limit: 400,
    batch_limit: 4,
    model: "local-review-v1",
  });
  await drain(worker);
  const old = worker.reviews(scope, 0).reviews.find((row) => row.evidence.session_id === id);
  assert.equal(old.state, "pending");
  worker.control(scope, "cancel");
  authorize(worker, 400);
  await drain(worker);
  const active = worker.reviews(scope, 0).reviews.filter((row) => row.evidence.session_id === id);
  assert.deepEqual(
    active.map((row) => [row.id, row.state]),
    [[old.id, "pending"]]
  );
  assert.equal((await items.detail(scope, item.id)).timeline.length, 0);
  await worker.review(scope, old.id, {
    action: "accept",
    version: active[0].version,
    item_id: item.id,
  });
  await assert.rejects(
    worker.review(scope, old.id, { action: "reject", version: active[0].version }),
    { status: 409 }
  );
  assert.equal((await items.detail(scope, item.id)).timeline.length, 1);
  assert.equal(
    db
      .prepare("SELECT decision FROM wm_ai_override WHERE opening=?")
      .pluck()
      .get(old.evidence.message_id),
    "accepted"
  );
});

test("classification boundaries: a pending predecessor and an independent newline task cannot write a link", async () => {
  transcripts.control("clear", scope);
  const ambiguous = "同时处理 EDGE-101 和 MISS-909 两个项目";
  const multiline = "修复 EDGE-101 订单筛选\n另做一套独立的海报排版";
  const item = items.create(scope, { title: "EDGE-101 订单筛选" });
  await addFixture("boundary-short", [ambiguous, "继续"]);
  await addFixture("boundary-newline", [multiline]);
  const worker = makeWorker(localModel);
  authorize(worker, 400);
  await drain(worker, 16);
  const links = (await items.detail(scope, item.id)).timeline.flatMap((entry) =>
    entry.messages.map(({ text }) => text)
  );
  const review = worker.reviews(scope, 0).reviews;
  assert.deepEqual(
    {
      links,
      decisions: review
        .filter((entry) => entry.evidence.session_id.startsWith("boundary-"))
        .map(({ state, reason, confidence }) => ({ state, reason, confidence })),
    },
    {
      links: [],
      decisions: Array.from({ length: 3 }, () => ({
        state: "pending",
        reason: "ambiguous",
        confidence: 0,
      })),
    }
  );
  worker.control(scope, "cancel");
});

test("classification boundaries: independent markdown lines split exactly while a single task keeps its details", async () => {
  transcripts.control("clear", scope);
  const a = items.create(scope, { title: "LIST-601 Billing filters" });
  const b = items.create(scope, { title: "LIST-602 Release artwork" });
  const lines = ["- 修复 LIST-601 订单筛选 🎯", "2. 另做 LIST-602 发布海报"];
  await addFixture("markdown-dual", [lines.join("\r\n")]);
  const cohesive = "修复 LIST-601 订单筛选\n现象：切换筛选后为空\n验收：刷新后保留当前筛选";
  await addFixture("markdown-single", [cohesive, "继续"]);
  await addFixture("inline-mixed", ["Fix LIST-601 filters and also design a separate poster"]);
  await addFixture("unbounded-list", ["- 修复 LIST-601 订单筛选\n- 独立的品牌海报"]);
  const worker = makeWorker(localModel);
  authorize(worker, 400);
  await drain(worker, 18);
  const read = async (item) =>
    (await items.detail(scope, item.id)).timeline.flatMap(({ messages }) =>
      messages.map(({ session_id, text }) => [session_id, text])
    );
  assert.deepEqual(
    (await read(a)).toSorted(),
    [
      ["markdown-dual", lines[0]],
      ["markdown-single", cohesive],
      ["markdown-single", "继续"],
    ].toSorted()
  );
  assert.deepEqual(await read(b), [["markdown-dual", lines[1]]]);
  const reviews = worker.reviews(scope, 0).reviews;
  const split = reviews.filter((entry) => entry.evidence.session_id === "markdown-dual");
  assert.deepEqual(
    split.map((entry) => entry.evidence.span).toSorted((a, b) => a[0] - b[0]),
    [
      [0, lines[0].length],
      [lines[0].length + 1, lines[0].length + 1 + lines[1].length],
    ]
  );
  for (const id of ["inline-mixed", "unbounded-list"]) {
    const entry = reviews.find((row) => row.evidence.session_id === id);
    assert.equal(entry.state, "pending");
    assert.equal(entry.confidence, 0);
    assert.equal(entry.item_id, null);
  }
  worker.control(scope, "cancel");
});

test("classification boundaries: an explicit decision resolves one predecessor in its own stream and scope", async () => {
  const all = { sources: null, providers: ["claude"] };
  transcripts.control("clear", all);
  db.prepare(
    "INSERT INTO remote_sources(id,label,host,status) VALUES('continuation-remote','Synthetic source','fixture.invalid','ok')"
  ).run();
  const issued = items.create(scope, { title: "OWNER-518 Candidate named in prompt" });
  const selected = items.create(scope, { title: "The goal explicitly selected by the reviewer" });
  const ambiguous = "同时修复 OWNER-518 的筛选并核对 MISS-662 的导出";
  const file = await addFixture("resolved-predecessor", [ambiguous]);
  await addFixture("foreign-continuation", ["继续"], "continuation-remote");
  const worker = makeWorker(localModel);
  if (worker.status(scope).state === "running") worker.control(scope, "cancel");
  const plan = worker.preview(all);
  worker.configure(all, {
    confirm: true,
    receipt: plan.receipt,
    daily_limit: 400,
    batch_limit: 16,
    model: "local-rules-v1",
  });
  await drain(worker);
  const prior = worker
    .reviews(scope, 0)
    .reviews.find((entry) => entry.evidence.session_id === "resolved-predecessor");
  assert.equal(prior.state, "pending");
  assert.equal(prior.item_id, null);
  assert(prior.candidates.some(({ id }) => id === issued.id));
  await worker.review(scope, prior.id, {
    action: "accept",
    version: prior.version,
    item_id: selected.id,
  });

  const subagents = path.join(dir, "resolved-predecessor", "subagents", "workflows", "fixture-run");
  fs.mkdirSync(subagents, { recursive: true });
  const writeContinuation = (uuid) =>
    JSON.stringify({
      type: "user",
      uuid,
      timestamp: "2026-02-10T10:01:00Z",
      message: { content: "继续" },
    }) + "\n";
  fs.writeFileSync(
    path.join(subagents, "agent-fixture-child.jsonl"),
    writeContinuation("isolated-child")
  );
  db.prepare(
    "INSERT INTO agents(id,session_id,name,type,workflow_run_id) VALUES('fixture-child',?,'Synthetic child','subagent','fixture-run')"
  ).run("resolved-predecessor");
  fs.appendFileSync(file, writeContinuation("owned-continuation"));
  await createIndexer(db).scanSession(
    db.prepare("SELECT * FROM sessions WHERE id=?").get("resolved-predecessor")
  );
  await drain(worker);
  const read = await items.detail(scope, selected.id);
  assert.deepEqual(
    read.timeline.flatMap(({ messages }) => messages.map(({ text }) => text)).sort(),
    [ambiguous, "继续"].sort()
  );
  assert.equal((await items.detail(scope, issued.id)).timeline.length, 0);
  const reviews = worker.reviews(all, 0).reviews;
  for (const entry of reviews.filter(
    ({ evidence }) =>
      evidence.session_id === "foreign-continuation" || evidence.agent_id === "fixture-child"
  )) {
    assert.equal(entry.state, "pending");
    assert.equal(entry.confidence, 0);
    assert.equal(entry.item_id, null);
  }
  const adopted = reviews.find(
    (entry) => entry.state === "automatic" && entry.item_id === selected.id
  );
  assert(adopted);
  assert.equal(adopted.evidence.agent_id, "main");
  assert.equal(adopted.reason, "same_turn_context");
  assert(reviews.some(({ evidence }) => evidence.agent_id === "fixture-child"));
  assert(
    !worker
      .reviews(scope, 0)
      .reviews.some(({ evidence }) => evidence.session_id === "foreign-continuation")
  );
  worker.control(all, "cancel");
  transcripts.control("clear", all);
});
test("classification boundaries: unproven multiline ownership stays out of the timeline and export", async () => {
  transcripts.control("clear", scope);
  const a = items.create(scope, { title: "PRIOR-101 订单筛选" });
  const b = items.create(scope, { title: "PRIOR-202 Release artwork" });
  const head = "修复 PRIOR-101 订单筛选";
  const unresolved = {
    "polite-repro": head + "\n请另做一套独立的海报排版",
    "no-prefix": head + "\n另做一套独立的海报排版",
    "synonym-paragraph": head + "\n\n辛苦出一版活动物料。",
    "mixed-language": head + "\nWould you put together launch artwork?",
    "reference-last": "麻烦把活动海报排出来\n\n" + head,
    "conditional-second-request": "Sketch the artwork.\nIf you have time, fix PRIOR-101 filters.",
    "open-code-fence": head + "\n```text\n请另做一套独立的海报排版",
    "numbered-tasks": "１）" + head + "\n２）海报首版",
    "bullets-no-reference": "- " + head + "\n- Poster layout",
    "different-heading": head + "\n\n## 活动物料\n海报排版",
    "second-reference-is-context": head + "\nThe issue first appeared after PRIOR-202.",
    "step-list-independent-request":
      head + "\n复现步骤：\n1. 打开订单页\n2. Could you make a poster?",
    "code-only-reference": "请设计活动物料\n~~~sql\nSELECT 'PRIOR-101';\n~~~",
    "foreign-fence-between-targets": [
      head,
      "```text",
      "甲项目的输出",
      "```",
      "Review PRIOR-202 release artwork",
    ].join("\n"),
  };
  const cohesive = {
    details: [
      head,
      "现象：切换筛选后为空。",
      "",
      "验收：刷新后保留当前筛选。",
      "该问题发生在重载之后。",
      "When filters are absent, keep the existing empty state.",
    ].join("\n"),
    steps: [
      head,
      "复现步骤：",
      "1. 打开列表",
      "2. 切换到历史订单",
      "Notes: the sample dates are UTC.",
    ].join("\n"),
    literals: [
      head,
      "Logs:",
      "```text",
      "Design BAD-404 poster; ERROR from fixture",
      "```",
      "Condition: the issue occurs on refresh.",
    ].join("\n"),
    "inline-code": head + "\nExample: `SELECT 'BAD-404';` is fixture text.",
  };

  for (const [id, prompt] of Object.entries({ ...unresolved, ...cohesive })) {
    await addFixture(id, [prompt]);
  }
  const split = ["1) " + head + " 🎯", "2) Could you review PRIOR-202 release artwork?"];
  await addFixture("owned-list", [split.join("\r\n")]);

  const worker = makeWorker(localModel);
  authorize(worker, 400);
  await drain(worker, 32);

  const reviews = worker.reviews(scope, 0).reviews;
  for (const [id, prompt] of Object.entries(unresolved)) {
    const review = reviews.find(({ evidence }) => evidence.session_id === id);
    assert.notEqual(review?.state, "automatic", id);
    if (id === "code-only-reference") continue;
    assert.equal(review?.state, "pending", id);
    assert.equal(review.reason, "ambiguous", id);
    assert.equal(review.item_id, null, id);
    assert.equal(review.confidence, 0, id);
    assert.equal(review.evidence.span, null, id);
    const original = await transcripts.context(
      db.prepare("SELECT * FROM sessions WHERE id=?").get(id),
      { ...anchorFor(id), before: 0, after: 0 }
    );
    assert.equal(original.status, "ok", id);
    assert.equal(original.messages[0].text, prompt, id);
  }
  const links = (detail) =>
    detail.timeline.flatMap(({ messages }) =>
      messages.map(({ session_id, text }) => [session_id, text])
    );
  assert.deepEqual(
    links(await items.detail(scope, a.id)).toSorted(),
    [...Object.entries(cohesive), ["owned-list", split[0]]].toSorted()
  );
  assert.deepEqual(links(await items.detail(scope, b.id)), [["owned-list", split[1]]]);

  for (const [item, index] of [
    [a, 0],
    [b, 1],
  ]) {
    const exported = await items.detail(scope, item.id, {
      exportMode: "all",
      bodyStats: { redactions: 0 },
    });
    const actual = links(exported).filter(([id]) => id === "owned-list");
    assert.deepEqual(actual, [["owned-list", split[index]]]);
    assert(
      exported.timeline.every(({ messages }) =>
        messages.every(({ session_id }) => !Object.hasOwn(unresolved, session_id))
      )
    );
    const selection = reviews.find(
      ({ item_id, evidence }) => item_id === item.id && evidence.session_id === "owned-list"
    );
    const start = index === 0 ? 0 : split[0].length + 1;
    assert.deepEqual(selection.evidence.span, [start, start + split[index].length]);
    const original = await transcripts.context(
      db.prepare("SELECT * FROM sessions WHERE id=?").get("owned-list"),
      { ...anchorFor("owned-list", selection.evidence.span), before: 0, after: 0 }
    );
    assert.equal(original.status, "ok");
    assert.deepEqual(original.range, selection.evidence.span);
    assert.equal(original.messages[0].text.slice(...original.range), split[index]);
  }
  worker.control(scope, "cancel");
});

test("classification coverage: matrix permits only proven whole turns and exact selections", async () => {
  transcripts.control("clear", scope);
  const cases = require("./fixtures/work-memory-multiline.json");
  const left = items.create(scope, { title: "LAB-101 订单筛选", projects: ["Atlas"] });
  const right = items.create(scope, { title: "LAB-202 发票导出", projects: ["Beacon"] });
  const unknown = items.create(scope, { title: "LAB-303 Date picker" });
  const expectedItems = new Map([
    ["LAB-101", left.id],
    ["LAB-202", right.id],
    ["LAB-303", unknown.id],
  ]);
  for (const { id, text } of cases) await addFixture("coverage-" + id, [text]);
  const worker = makeWorker(localModel);
  authorize(worker, 1000);
  await drain(worker, 275);
  const reviews = new Map();
  for (let offset = 0; offset !== null; ) {
    const page = worker.reviews(scope, offset);
    for (const row of page.reviews) {
      const id = row.evidence.session_id;
      if (id.startsWith("coverage-")) reviews.set(id, [...(reviews.get(id) ?? []), row]);
    }
    offset = page.next;
  }
  const getMessages = (timeline) => timeline.flatMap(({ messages = [] }) => messages);
  const evidence = new Map();
  for (const item of [left, right, unknown]) {
    const exported = await items.detail(scope, item.id, {
      exportMode: "all",
      bodyStats: { redactions: 0 },
    });
    let view = [];
    for (let offset = 0; offset !== null; ) {
      const page = await items.detail(scope, item.id, { offset });
      view = view.concat(getMessages(page.timeline));
      offset = page.next;
    }
    const saved = getMessages(exported.timeline);
    const shape = ({ session_id, message_id, start, end, text }) => [
      session_id,
      message_id,
      start,
      end,
      text,
    ];
    assert.deepEqual(view.map(shape), saved.map(shape));
    for (const message of saved) {
      const id = message.session_id;
      evidence.set(id, [...(evidence.get(id) ?? []), { ...message, item: item.id }]);
    }
  }
  const totals = Object.fromEntries(
    [...new Set(cases.map(({ group }) => group))].map((group) => [
      group,
      { whole: 0, split: 0, review: 0, unsafe: 0, withheld: 0, unexpected: 0 },
    ])
  );
  const mismatches = [];
  for (const { id, group, expect, text, owner = "LAB-101" } of cases) {
    const sessionId = "coverage-" + id;
    const rows = reviews.get(sessionId) ?? [];
    const linked = evidence.get(sessionId) ?? [];
    const original = text.replace(/\r\n?/g, "\n");
    let outcome = linked.length ? "unsafe" : "unexpected";
    if (
      !linked.length &&
      rows.length === 1 &&
      rows[0].state === "pending" &&
      rows[0].reason === "ambiguous" &&
      rows[0].item_id === null &&
      rows[0].confidence === 0 &&
      rows[0].evidence.span === null
    ) {
      outcome = expect === "review" ? "review" : "withheld";
    } else if (rows.length === linked.length) {
      if (
        linked.length === 1 &&
        linked[0].item === expectedItems.get(owner) &&
        linked[0].text === original &&
        rows[0].state === "automatic" &&
        rows[0].evidence.span === null &&
        expect === "whole"
      ) {
        outcome = "whole";
      } else if (linked.length === 2 && expect === "split") {
        const ordered = rows.toSorted(
          (a, b) => (a.evidence.span?.[0] ?? 0) - (b.evidence.span?.[0] ?? 0)
        );
        const expected = [...original.matchAll(/[^;；\n]+/g)]
          .map((match) => {
            const value = match[0].trim();
            const start = match.index + match[0].indexOf(value);
            return { value, span: [start, start + value.length] };
          })
          .filter(({ value }) => value);
        assert.equal(expected.length, 2, id);
        for (let index = 0; index < expected.length; index++) {
          const { value, span } = expected[index];
          const item = expectedItems.get(value.match(/LAB-\d+/)?.[0]);
          const row = ordered[index];
          const saved = linked.find((entry) => entry.item === item);
          assert.equal(row.state, "automatic", id);
          assert.equal(row.item_id, item, id);
          assert.deepEqual(row.evidence.span, span, id);
          assert.deepEqual([saved?.text, saved?.start, saved?.end], [value, ...span], id);
          const context = await transcripts.context(
            db.prepare("SELECT * FROM sessions WHERE id=?").get(sessionId),
            { ...anchorFor(sessionId, span), before: 0, after: 0 }
          );
          assert.equal(context.status, "ok", id);
          assert.deepEqual(context.range, span, id);
          assert.equal(context.messages[0].text.slice(...context.range), value, id);
        }
        outcome = "split";
      }
    }
    totals[group][outcome]++;
    if (outcome !== expect) {
      mismatches.push({
        id,
        group,
        expect,
        outcome,
        rows: rows.map(({ state, confidence }) => [state, confidence]),
        writes: linked.length,
      });
    }
  }
  worker.control(scope, "cancel");
  console.log("Synthetic classification matrix:", JSON.stringify({ totals, mismatches }));
  const allowedCoverageGaps = new Set([
    "blind-whole-01",
    "blind-whole-02",
    "blind-whole-03",
    "blind-whole-04",
    "blind-whole-05",
    "blind-whole-07",
    "blind-whole-09",
    "blind-split-07",
  ]);
  assert.deepEqual(
    mismatches.filter(({ id, outcome }) => outcome !== "withheld" || !allowedCoverageGaps.has(id)),
    []
  );
});

test(
  "automatic split rechecks sibling project ownership after the adapter returns",
  { timeout: 5000 },
  async () => {
    transcripts.control("clear", scope);
    const a = items.create(scope, { title: "RACE-731 Filters", projects: ["Atlas"] });
    const b = items.create(scope, { title: "RACE-732 Exports", projects: ["Beacon"] });
    await addFixture("live-project-edit", [
      "Fix RACE-731 filters in project Atlas.\nReview RACE-732 exports in project Beacon.",
    ]);
    const entered = Promise.withResolvers();
    const release = Promise.withResolvers();
    let held = false;
    const worker = makeWorker((model) => ({
      async classify(input) {
        if (!held) {
          held = true;
          entered.resolve(input);
          await release.promise;
        }
        return localModel(model).classify(input);
      },
    }));
    authorize(worker, 400);
    await worker.tick();
    now += 1500;
    const running = worker.tick();
    const first = await Promise.race([
      entered.promise,
      running.then(() => assert.fail("The split never reached the local adapter")),
    ]);
    assert.equal(first.ownershipUnresolved, false);
    assert(first.segment.span);
    // Edit the sibling, not the item whose version the pending write already checks.
    const sibling = first.candidates[0].id === a.id ? b : a;
    items.update(scope, sibling.id, sibling.version, { projects: ["Orion"] });
    release.resolve();
    await running;
    await drain(worker);
    for (const item of [a, b]) {
      const view = await items.detail(scope, item.id);
      assert.equal(view.timeline.length, 0);
    }
    const reviews = worker
      .reviews(scope, 0)
      .reviews.filter(({ evidence }) => evidence.session_id === "live-project-edit");
    assert.equal(reviews.length, 1);
    assert.deepEqual(
      [reviews[0].state, reviews[0].item_id, reviews[0].reason, reviews[0].confidence],
      ["pending", null, "ambiguous", 0]
    );
    worker.control(scope, "cancel");
  }
);
