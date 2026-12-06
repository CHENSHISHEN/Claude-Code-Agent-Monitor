/**
 * @file Tests that usage inherited from another session is counted once. A
 * resumed or forked Codex rollout opens with the cumulative counters of the
 * thread it continues, and Claude Code copies the history of the session it
 * was resumed or forked from into the new transcript. Covers live ingestion,
 * the history importer, the dated reads behind analytics, and the one-time
 * repair of totals stored before the rule existed.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { once } = require("node:events");
const { zstdCompressSync } = require("node:zlib");

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), `inherited-usage-${process.pid}-`));
const CLAUDE_HOME = path.join(ROOT, "claude");
const PROJECT_DIR = path.join(CLAUDE_HOME, "projects", "-tmp-proj");
const CODEX_HOME = path.join(ROOT, "codex");
fs.mkdirSync(PROJECT_DIR, { recursive: true });
process.env.NODE_ENV = "test";
process.env.CLAUDE_HOME = CLAUDE_HOME;
process.env.DASHBOARD_CODEX_HOME = CODEX_HOME;
process.env.DASHBOARD_AGY_HOME = path.join(ROOT, "agy");
process.env.DASHBOARD_DATA_DIR = path.join(ROOT, "data");
process.env.DASHBOARD_DB_PATH = path.join(ROOT, "data", "dashboard.db");
process.env.DASHBOARD_REMOTE_SYNC_MS = "0";
process.env.DASHBOARD_LIVENESS_PROBE = "0";
process.env.DASHBOARD_MAGPIE_SYNC_MS = "0";

const dbModule = require("../db");
const { db, stmts } = dbModule;
const { createApp, startServer, repairInheritedTokenTotals } = require("../index");
const TranscriptCache = require("../lib/transcript-cache");
const { findCompressedCodexRollouts } = require("../lib/codex-home");
const { ingestCodexTranscript } = require("../lib/codex-ingest");
const { readTimedTranscriptUsage } = require("../lib/token-usage");
const { parseSessionFile } = require("../../scripts/import-history");
const { syncLocalMagpieUsage } = require("../lib/magpie-usage");
const { repairInheritedUsage } = require("../lib/inherited-usage-repair");

const MARKER = path.join(path.dirname(dbModule.DB_PATH), ".token-repair-v3.done");

after(() => {
  if (db) db.close();
  fs.rmSync(ROOT, { recursive: true, force: true });
});

const THREAD = "01900000-0000-7000-8000-0000000000a1";
const SEGMENT = "01900000-0000-7000-8000-0000000000b2";
const PARENT = "11111111-2222-3333-4444-555555555555";
const FORK = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const MODEL = "claude-test-4-8";
const CODEX_MODEL = "gpt-test";

const usage = (input, output, cacheRead = 0) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: cacheRead,
});
/** One assistant transcript entry; `requestSessionId` marks a copied (inherited) one. */
let entryClock = 0;
const assistant = (id, tokens, requestSessionId) =>
  JSON.stringify({
    type: "assistant",
    sessionId: FORK,
    ...(requestSessionId ? { requestSessionId } : {}),
    timestamp: new Date(
      Date.parse("2026-09-01T10:00:00.000Z") + (entryClock += 60000)
    ).toISOString(),
    cwd: "/tmp/proj",
    message: { id, model: MODEL, usage: tokens, content: [{ type: "text", text: "x" }] },
  });
const tokenCount = (timestamp, total, last) => ({
  timestamp,
  type: "event_msg",
  payload: {
    type: "token_count",
    info: {
      total_token_usage: total,
      ...(last ? { last_token_usage: last } : {}),
    },
  },
});
const write = (file, rows) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    rows.map((row) => (typeof row === "string" ? row : JSON.stringify(row))).join("\n") + "\n"
  );
  return file;
};
const writeArchive = (file, rows) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    zstdCompressSync(Buffer.from(rows.map((row) => JSON.stringify(row)).join("\n") + "\n"))
  );
  return file;
};
const tokensOf = (sessionId) =>
  Object.fromEntries(
    stmts.getTokensBySession
      .all(sessionId)
      .map((row) => [
        `${row.model}/${row.context_size}`,
        [row.input_tokens, row.output_tokens, row.cache_read_tokens],
      ])
  );
const forkedTranscript = () =>
  write(path.join(PROJECT_DIR, `${FORK}.jsonl`), [
    assistant("msg_inherited", usage(1000, 100, 5000), PARENT),
    assistant("msg_inherited", usage(1000, 100, 5000), PARENT),
    assistant("msg_own_1", usage(20, 2, 200)),
    // A future CLI may stamp every entry; only a foreign session id means inherited.
    assistant("msg_own_2", usage(40, 4, 300), FORK),
  ]);
/** The fork's own usage: 20 + 40 non-cached input, 2 + 4 output, 200 + 300 cached. */
const OWN = { [`${MODEL}/short`]: [60, 6, 500] };
/** What a build that counted the copied history stored for the same session. */
const OWN_PLUS_INHERITED = { [`${MODEL}/short`]: [1060, 106, 5500] };
/** The resumed rollout's opening snapshot carries what the earlier segment already used. */
const RESUMED_OPENING = { input_tokens: 5000, cached_input_tokens: 4000, output_tokens: 500 };
const RESUMED_OWN_CALL = { input_tokens: 300, cached_input_tokens: 200, output_tokens: 20 };
const resumedRollout = () => [
  {
    type: "session_meta",
    payload: { id: THREAD, timestamp: "2026-09-02T10:00:00.000Z", cwd: "/tmp/proj" },
  },
  { type: "turn_context", payload: { model: CODEX_MODEL } },
  tokenCount("2026-09-02T10:01:00Z", RESUMED_OPENING, RESUMED_OWN_CALL),
  tokenCount(
    "2026-09-02T10:02:00Z",
    { input_tokens: 5400, cached_input_tokens: 4300, output_tokens: 530 },
    { input_tokens: 400, cached_input_tokens: 300, output_tokens: 30 }
  ),
];
const resumedPath = () =>
  path.join(
    CODEX_HOME,
    "sessions",
    "2026",
    "09",
    "02",
    `rollout-2026-09-02T10-00-00-${THREAD}_${SEGMENT}.jsonl`
  );
const cleanCodex = (id) => {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  db.prepare("DELETE FROM codex_ingest_state WHERE session_id = ?").run(id);
};

/** The repair is deferred ~8s; drive its timer without waiting in real time. */
async function runRepairNow() {
  const realSetTimeout = global.setTimeout;
  const pending = [];
  global.setTimeout = (fn) => {
    pending.push(fn);
    return { unref() {} };
  };
  try {
    repairInheritedTokenTotals();
  } finally {
    global.setTimeout = realSetTimeout;
  }
  for (const fn of pending) await fn();
}

describe("inherited usage: Codex ingestion", () => {
  it("counts a resumed rollout's opening snapshot as its own call, not the inherited total", () => {
    const file = write(resumedPath(), resumedRollout());
    try {
      ingestCodexTranscript(file);
      // Each call's non-cached input, output and cached input.
      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [200, 50, 500] });
    } finally {
      cleanCodex(THREAD);
      fs.rmSync(file, { force: true });
    }
  });

  it("keeps counting a fresh rollout from zero", () => {
    // A fresh thread opens with nothing inherited, so its total is its last call.
    const opening = { input_tokens: 300, cached_input_tokens: 200, output_tokens: 20 };
    const file = write(
      path.join(
        CODEX_HOME,
        "sessions",
        "2026",
        "09",
        "01",
        `rollout-2026-09-01T09-00-00-${THREAD}.jsonl`
      ),
      [
        ...resumedRollout().slice(0, 2),
        tokenCount("2026-09-02T10:01:00Z", opening, opening),
        tokenCount(
          "2026-09-02T10:02:00Z",
          { input_tokens: 700, cached_input_tokens: 500, output_tokens: 50 },
          { input_tokens: 400, cached_input_tokens: 300, output_tokens: 30 }
        ),
      ]
    );
    try {
      ingestCodexTranscript(file);
      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [200, 50, 500] });
    } finally {
      cleanCodex(THREAD);
      fs.rmSync(file, { force: true });
    }
  });
});

describe("inherited usage: dated reads behind analytics", () => {
  it("reads a rollout's opening snapshot as its own call", async () => {
    const file = write(resumedPath(), resumedRollout());
    try {
      const calls = await readTimedTranscriptUsage(file, "codex", CODEX_MODEL);
      assert.deepEqual(
        calls.map((call) => [call.input, call.output, call.cacheRead, call.context_size]),
        [
          [100, 20, 200, "short"],
          [100, 30, 300, "short"],
        ]
      );
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  it("files a resumed rollout under the thread it continues", () => {
    const archived = writeArchive(
      path.join(
        CODEX_HOME,
        "archived_sessions",
        `rollout-2026-09-02T10-00-00-${THREAD}_${SEGMENT}.jsonl.zst`
      ),
      resumedRollout()
    );
    try {
      assert.deepEqual([...findCompressedCodexRollouts(CODEX_HOME).keys()], [THREAD]);
    } finally {
      fs.rmSync(archived, { force: true });
    }
  });

  it("allocates every archived segment of a resumed local thread to the day it ran", async () => {
    const archived = path.join(CODEX_HOME, "archived_sessions");
    writeArchive(path.join(archived, `rollout-2026-10-01T09-00-00-${THREAD}.jsonl.zst`), [
      { type: "turn_context", payload: { model: CODEX_MODEL } },
      tokenCount(
        "2026-10-01T10:00:00Z",
        { input_tokens: 100, output_tokens: 10 },
        { input_tokens: 100, output_tokens: 10 }
      ),
      tokenCount(
        "2026-10-01T11:00:00Z",
        { input_tokens: 150, output_tokens: 15 },
        { input_tokens: 50, output_tokens: 5 }
      ),
    ]);
    writeArchive(
      path.join(archived, `rollout-2026-10-02T09-00-00-${THREAD}_${SEGMENT}.jsonl.zst`),
      resumedRollout()
        .slice(0, 3)
        .map((row, index) =>
          index === 2
            ? tokenCount(
                "2026-10-02T10:00:00Z",
                { input_tokens: 220, output_tokens: 22 },
                { input_tokens: 70, output_tokens: 7 }
              )
            : row
        )
    );
    writeArchive(
      path.join(archived, `rollout-2026-10-02T09-30-00-${THREAD}_${SEGMENT}.jsonl.zst`),
      [
        { type: "turn_context", payload: { model: CODEX_MODEL } },
        tokenCount(
          "2026-10-02T11:00:00Z",
          { input_tokens: 300, output_tokens: 31 },
          { input_tokens: 80, output_tokens: 9 }
        ),
      ]
    );
    // What corrected ingestion stores: both segments' own calls only.
    db.prepare(
      `INSERT INTO sessions(id,name,provider,source,started_at,transcript_path) VALUES
        (?, 'Resumed Codex', 'codex', 'local', '2026-10-01T10:00:00Z', ?)`
    ).run(THREAD, resumedPath());
    db.prepare(
      `INSERT INTO token_usage(session_id,model,input_tokens,output_tokens) VALUES (?, ?, 300, 31)`
    ).run(THREAD, CODEX_MODEL);
    const server = await startServer(createApp(), 0);
    try {
      const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/analytics?sources=local&providers=codex` +
          "&from=2026-10-01T00:00:00Z&to=2026-10-03T00:00:00Z&time_zone=UTC"
      );
      assert.equal(response.status, 200);
      const analytics = await response.json();
      assert.deepEqual(analytics.daily_tokens, [
        { date: "2026-10-01", tokens: 165, estimated_tokens: 0 },
        { date: "2026-10-02", tokens: 166, estimated_tokens: 0 },
      ]);
      assert.equal(analytics.estimated_tokens, 0);
    } finally {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
      cleanCodex(THREAD);
      fs.rmSync(archived, { recursive: true, force: true });
    }
  });
});

describe("inherited usage: Claude transcripts", () => {
  it("live parsing counts only the usage requested by the session itself", () => {
    const file = forkedTranscript();
    const cache = new TranscriptCache();
    const bucket = () =>
      Object.values(cache.extract(file).tokensByModel).map((b) => [b.input, b.output, b.cacheRead]);
    try {
      assert.deepEqual(bucket(), Object.values(OWN));
      // A later record of the copied history must not bring the inherited usage back.
      fs.appendFileSync(file, assistant("msg_own_3", usage(5, 1, 50)) + "\n");
      assert.deepEqual(bucket(), [[65, 7, 550]]);
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  it("history import derives the same totals as live parsing", async () => {
    const file = forkedTranscript();
    try {
      const session = await parseSessionFile(file);
      assert.deepEqual(
        Object.values(session.tokensByModel).map((b) => [b.input, b.output, b.cacheRead]),
        Object.values(OWN)
      );
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  it("dated reads skip the copied history", async () => {
    const file = forkedTranscript();
    try {
      const calls = await readTimedTranscriptUsage(file, "claude");
      assert.deepEqual(
        calls.map((call) => [call.input, call.output]),
        [
          [20, 2],
          [40, 4],
        ]
      );
    } finally {
      fs.rmSync(file, { force: true });
    }
  });
});

describe("Antigravity usage from this machine's magpie", () => {
  const LOCAL = "01900000-0000-7000-8000-0000000000e5";
  const REMOTE = "01900000-0000-7000-8000-0000000000f6";
  const insertAgy = (id, source) =>
    stmts.insertAgySession.run(
      id,
      "Agy",
      "completed",
      "/tmp/proj",
      "gemini-test",
      source,
      "2026-11-01T10:00:00.000Z",
      "2026-11-01T11:00:00.000Z",
      null,
      null
    );

  it("stamps usage onto the Antigravity sessions of this machine only", async () => {
    insertAgy(LOCAL, "local");
    insertAgy(REMOTE, "src_other");
    try {
      const result = await syncLocalMagpieUsage(dbModule, {
        bin: "magpie",
        run: async () =>
          JSON.stringify([
            {
              id: LOCAL,
              agent: "agy",
              models: [
                {
                  model: "gemini-test",
                  input: 1200,
                  output: 300,
                  cache_read: 5000,
                  cache_write: 0,
                },
              ],
            },
            {
              id: REMOTE,
              agent: "agy",
              models: [
                { model: "gemini-test", input: 99, output: 99, cache_read: 99, cache_write: 0 },
              ],
            },
          ]),
      });
      assert.equal(result.sessions, 1);
      assert.deepEqual(tokensOf(LOCAL), { [`${"gemini-test"}/short`]: [1200, 300, 5000] });
      assert.deepEqual(tokensOf(REMOTE), {}, "another source's session is left to its own sync");
    } finally {
      for (const id of [LOCAL, REMOTE]) db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
    }
  });
});

describe("inherited usage: one-time repair of stored totals", () => {
  const dropRepairArtifacts = () => {
    fs.rmSync(MARKER, { force: true });
    db.exec("DROP TABLE IF EXISTS token_usage_pre_repair_v3");
  };

  it("takes the inherited Codex opening out of totals stored before the rule", async () => {
    dropRepairArtifacts();
    const file = write(resumedPath(), resumedRollout());
    // What the earlier ingestor stored: the opening snapshot's whole inherited total.
    stmts.insertSession.run(THREAD, "Resumed", "completed", "/tmp/proj", CODEX_MODEL, null);
    stmts.upsertCodexTokenDelta.run(THREAD, CODEX_MODEL, "standard", "short", 1100, 530, 4300, 0);
    db.prepare(
      `INSERT INTO codex_ingest_state(transcript_path, session_id, byte_offset, opening_unrepaired)
       VALUES (?, ?, ?, 1)`
    ).run(file, THREAD, fs.statSync(file).size);
    try {
      await runRepairNow();

      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [200, 50, 500] });
      const state = db
        .prepare("SELECT opening_unrepaired FROM codex_ingest_state WHERE transcript_path = ?")
        .get(file);
      assert.equal(state.opening_unrepaired, 0);
      const snapshot = db
        .prepare("SELECT input_tokens FROM token_usage_pre_repair_v3 WHERE session_id = ?")
        .get(THREAD);
      assert.equal(snapshot.input_tokens, 1100, "the pre-repair rows stay recoverable");

      // A second pass (marker removed) must not subtract anything again.
      fs.rmSync(MARKER, { force: true });
      await runRepairNow();
      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [200, 50, 500] });
    } finally {
      cleanCodex(THREAD);
      dropRepairArtifacts();
      fs.rmSync(file, { force: true });
    }
  });

  it("leaves a rollout first ingested under the rule alone", async () => {
    dropRepairArtifacts();
    const file = write(resumedPath(), resumedRollout());
    stmts.insertSession.run(THREAD, "Resumed", "completed", "/tmp/proj", CODEX_MODEL, null);
    stmts.upsertCodexTokenDelta.run(THREAD, CODEX_MODEL, "standard", "short", 200, 50, 500, 0);
    db.prepare(
      `INSERT INTO codex_ingest_state(transcript_path, session_id, byte_offset) VALUES (?, ?, ?)`
    ).run(file, THREAD, fs.statSync(file).size);
    try {
      await runRepairNow();
      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [200, 50, 500] });
      assert.equal(
        db
          .prepare(
            "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'token_usage_pre_repair_v3'"
          )
          .get().n,
        0,
        "nothing to repair means no snapshot table"
      );
    } finally {
      cleanCodex(THREAD);
      dropRepairArtifacts();
      fs.rmSync(file, { force: true });
    }
  });

  it("settles a rollout that records no usage snapshot yet", async () => {
    const file = write(resumedPath(), resumedRollout().slice(0, 2));
    const flag = () =>
      db
        .prepare("SELECT opening_unrepaired FROM codex_ingest_state WHERE transcript_path = ?")
        .get(file).opening_unrepaired;
    try {
      db.prepare(
        `INSERT INTO codex_ingest_state(transcript_path, session_id, byte_offset, opening_unrepaired)
         VALUES (?, ?, ?, 1)`
      ).run(file, THREAD, fs.statSync(file).size);
      const result = await repairInheritedUsage(dbModule, { codexHome: CODEX_HOME });
      assert.equal(result.unreadable, 0);
      assert.equal(result.codexSessions, 0);
      assert.equal(flag(), 0, "nothing was ever counted from this rollout");
    } finally {
      cleanCodex(THREAD);
      fs.rmSync(file, { force: true });
    }
  });

  it("leaves a session whose bucket no longer holds the inherited amount as it is", async () => {
    dropRepairArtifacts();
    const file = write(resumedPath(), resumedRollout());
    const flag = () =>
      db
        .prepare("SELECT opening_unrepaired FROM codex_ingest_state WHERE transcript_path = ?")
        .get(file).opening_unrepaired;
    try {
      stmts.insertSession.run(THREAD, "Resumed", "completed", "/tmp/proj", CODEX_MODEL, null);
      // Only part of the inherited opening is still stored, as after a rebuild.
      stmts.upsertCodexTokenDelta.run(THREAD, CODEX_MODEL, "standard", "short", 100, 50, 400, 0);
      db.prepare(
        `INSERT INTO codex_ingest_state(transcript_path, session_id, byte_offset, opening_unrepaired)
         VALUES (?, ?, ?, 1)`
      ).run(file, THREAD, fs.statSync(file).size);
      const result = await repairInheritedUsage(dbModule, { codexHome: CODEX_HOME });
      assert.deepEqual([result.codexSessions, result.unreadable], [0, 1]);
      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [100, 50, 400] });
      assert.equal(flag(), 1, "a later pass may still settle it");
      assert.equal(
        db
          .prepare(
            "SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'token_usage_pre_repair_v3'"
          )
          .get().n,
        0
      );
    } finally {
      cleanCodex(THREAD);
      dropRepairArtifacts();
      fs.rmSync(file, { force: true });
    }
  });

  it("drops a bucket the inherited opening filled on its own", async () => {
    dropRepairArtifacts();
    const file = write(resumedPath(), [
      ...resumedRollout().slice(0, 2),
      tokenCount(
        "2026-09-02T10:01:00Z",
        { input_tokens: 400000, cached_input_tokens: 300000, output_tokens: 900 },
        RESUMED_OWN_CALL
      ),
    ]);
    try {
      stmts.insertSession.run(THREAD, "Resumed", "completed", "/tmp/proj", CODEX_MODEL, null);
      // The whole inherited total, a long-context call as the earlier build filed it.
      stmts.upsertCodexTokenDelta.run(
        THREAD,
        CODEX_MODEL,
        "standard",
        "long",
        100000,
        900,
        300000,
        0
      );
      db.prepare(
        `INSERT INTO codex_ingest_state(transcript_path, session_id, byte_offset, opening_unrepaired)
         VALUES (?, ?, ?, 1)`
      ).run(file, THREAD, fs.statSync(file).size);
      const result = await repairInheritedUsage(dbModule, { codexHome: CODEX_HOME });
      assert.equal(result.codexSessions, 1);
      assert.deepEqual(tokensOf(THREAD), { [`${CODEX_MODEL}/short`]: [100, 20, 200] });
    } finally {
      cleanCodex(THREAD);
      dropRepairArtifacts();
      fs.rmSync(file, { force: true });
    }
  });

  it("re-derives a Claude session that counted the history it was forked from", async () => {
    dropRepairArtifacts();
    const file = forkedTranscript();
    try {
      stmts.insertSession.run(FORK, "Fork", "completed", "/tmp/proj", MODEL, null);
      stmts.setSessionTranscriptPath.run(file, FORK);
      stmts.replaceTokenUsage.run(
        FORK,
        MODEL,
        "standard",
        "global",
        "standard",
        1060,
        106,
        5500,
        0,
        0,
        0,
        0,
        0
      );

      await runRepairNow();

      assert.deepEqual(tokensOf(FORK), OWN);
      assert.ok(fs.existsSync(MARKER), "a completed pass writes its marker");
    } finally {
      db.prepare("DELETE FROM sessions WHERE id = ?").run(FORK);
      dropRepairArtifacts();
      fs.rmSync(file, { force: true });
    }
  });

  it("honours the DASHBOARD_TOKEN_REPAIR=0 opt-out", async () => {
    dropRepairArtifacts();
    const file = forkedTranscript();
    const prior = process.env.DASHBOARD_TOKEN_REPAIR;
    process.env.DASHBOARD_TOKEN_REPAIR = "0";
    try {
      stmts.insertSession.run(FORK, "Fork", "completed", "/tmp/proj", MODEL, null);
      stmts.setSessionTranscriptPath.run(file, FORK);
      stmts.replaceTokenUsage.run(
        FORK,
        MODEL,
        "standard",
        "global",
        "standard",
        1060,
        106,
        5500,
        0,
        0,
        0,
        0,
        0
      );
      await runRepairNow();
      assert.deepEqual(tokensOf(FORK), { [`${MODEL}/short`]: [1060, 106, 5500] });
      assert.equal(fs.existsSync(MARKER), false, "opt-out must not consume the one-time marker");
    } finally {
      if (prior === undefined) delete process.env.DASHBOARD_TOKEN_REPAIR;
      else process.env.DASHBOARD_TOKEN_REPAIR = prior;
      db.prepare("DELETE FROM sessions WHERE id = ?").run(FORK);
      dropRepairArtifacts();
      fs.rmSync(file, { force: true });
    }
  });
});
