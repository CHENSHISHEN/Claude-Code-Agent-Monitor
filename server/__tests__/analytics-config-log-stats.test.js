/**
 * @file Verifies the analytics token statistics against hand-built Claude and
 * Codex logs: recorded calls land in the hour/day/week/month buckets of the
 * viewer's time zone per model, the undated remainder of a session is
 * estimated at its start, and time windows, sources and providers narrow every
 * figure additively. All expected values are hand-computed literals.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
const { it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { once } = require("node:events");
const { zstdCompressSync } = require("node:zlib");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-analytics-stats-"));
process.env.NODE_ENV = "test";
process.env.CLAUDE_HOME = path.join(root, "claude");
process.env.CODEX_HOME = path.join(root, "codex");
// The dashboard-specific override outranks CODEX_HOME, so pin both.
process.env.DASHBOARD_CODEX_HOME = process.env.CODEX_HOME;
process.env.DASHBOARD_DATA_DIR = path.join(root, "data");
process.env.DASHBOARD_DB_PATH = path.join(root, "test.db");
const { createApp, startServer } = require("../index");
const { db } = require("../db");

const ALPHA = "aaaaaaaa-0000-4000-8000-000000000001";
const BRAVO = "bbbbbbbb-0000-4000-8000-000000000002";
const CHARLIE = "cccccccc-0000-4000-8000-000000000003";
const DELTA = "dddddddd-0000-4000-8000-000000000004";
const ECHO = "eeeeeeee-0000-4000-8000-000000000005";
const FOXTROT = "ffffffff-0000-4000-8000-000000000006";

const lines = (rows) => rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
const write = (file, rows) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines(rows));
};
// One assistant response in a Claude transcript.
const claudeCall = (at, id, model, input, output, cacheRead, cacheWrite) => ({
  timestamp: at,
  type: "assistant",
  message: {
    id,
    model,
    usage: {
      input_tokens: input,
      output_tokens: output,
      cache_read_input_tokens: cacheRead,
      cache_creation_input_tokens: cacheWrite,
    },
  },
});
// A Codex rollout stores running totals; each call is the difference to the previous line.
// Archives also repeat the call's own usage in last_token_usage.
const codexCount = (at, input, cached, output, last) => ({
  timestamp: at,
  type: "event_msg",
  payload: {
    type: "token_count",
    info: {
      total_token_usage: {
        input_tokens: input,
        cached_input_tokens: cached,
        output_tokens: output,
      },
      ...(last && {
        last_token_usage: {
          input_tokens: last[0],
          cached_input_tokens: last[1],
          output_tokens: last[2],
        },
      }),
    },
  },
});

// Alpha's cwd "/fx/alpha" encodes to "-fx-alpha". Its transcript_path is NULL, so the
// dashboard has to infer both the main and the subagent transcript from CLAUDE_HOME.
const alphaDir = path.join(process.env.CLAUDE_HOME, "projects", "-fx-alpha");
write(path.join(alphaDir, `${ALPHA}.jsonl`), [
  claudeCall("2026-09-30T16:30:00Z", "msg_r3", "fx-claude-a", 300, 30, 3000, 0),
  claudeCall("2026-09-30T17:30:00Z", "msg_r4", "fx-claude-a", 400, 40, 4000, 0),
  claudeCall("2026-10-04T15:30:00Z", "msg_r1", "fx-claude-a", 100, 10, 1000, 200),
  claudeCall("2026-10-04T16:59:00Z", "msg_r2", "fx-claude-a", 150, 5, 2000, 0),
  claudeCall("2026-10-04T17:00:05Z", "msg_r2", "fx-claude-a", 200, 20, 2000, 0),
  claudeCall("2026-10-05T04:30:00Z", "msg_r5", "fx-claude-a", 500, 50, 5000, 0),
]);
write(path.join(alphaDir, ALPHA, "subagents", "agent-b1.jsonl"), [
  claudeCall("2026-10-04T18:00:00Z", "msg_s1", "fx-claude-b", 50, 5, 500, 50),
  claudeCall("2026-10-05T05:00:00Z", "msg_s2", "fx-claude-b", 30, 3, 0, 0),
]);
const charlieRollout = path.join(
  process.env.CODEX_HOME,
  "sessions",
  "2026",
  "10",
  "01",
  `rollout-2026-10-01T08-00-00-${CHARLIE}.jsonl`
);
write(charlieRollout, [
  { timestamp: "2026-10-01T08:00:00Z", type: "turn_context", payload: { model: "fx-codex" } },
  codexCount("2026-10-02T09:15:00Z", 1000, 600, 40),
  codexCount("2026-10-02T09:16:00Z", 1000, 600, 40),
  codexCount("2026-10-02T10:20:00Z", 3000, 2400, 90),
  codexCount("2026-10-05T04:45:00Z", 3100, 2400, 130),
  codexCount("2026-10-05T05:30:00Z", 303100, 300000, 131),
]);
// Delta's live rollout is gone; only the compressed archive is left. Its lines carry the
// call's own usage in last_token_usage, and 08:46 repeats 08:45 without a new call.
const deltaArchive = path.join(
  process.env.CODEX_HOME,
  "archived_sessions",
  `rollout-2026-10-03T08-00-00-${DELTA}.jsonl.zst`
);
fs.mkdirSync(path.dirname(deltaArchive), { recursive: true });
fs.writeFileSync(
  deltaArchive,
  zstdCompressSync(
    Buffer.from(
      lines([
        {
          timestamp: "2026-10-03T08:00:00Z",
          type: "turn_context",
          payload: { model: "fx-codex-old" },
        },
        codexCount("2026-10-03T08:30:00Z", 500, 100, 20, [500, 100, 20]),
        codexCount("2026-10-03T08:45:00Z", 700, 300, 25, [200, 200, 5]),
        codexCount("2026-10-03T08:46:00Z", 700, 300, 25, [200, 200, 5]),
      ])
    )
  )
);
const echoTranscript = path.join(root, "echo.jsonl");
const foxtrotTranscript = path.join(root, "foxtrot.jsonl");
write(echoTranscript, [claudeCall("2026-10-06T10:00:00Z", "msg_e", "fx-win-e", 500, 0, 0, 0)]);
write(foxtrotTranscript, [claudeCall("2026-10-06T11:00:00Z", "msg_f", "fx-win-f", 100, 0, 0, 0)]);

db.exec(`INSERT INTO sessions
  (id, name, provider, source, status, cwd, model, started_at, ended_at, updated_at, transcript_path) VALUES
  ('${ALPHA}', 'Alpha', 'claude', 'local', 'completed', '/fx/alpha', NULL, '2026-09-30T16:15:00Z', '2026-10-05T05:00:00Z', '', NULL),
  ('${BRAVO}', 'Bravo', 'claude', 'src_fx', 'completed', NULL, NULL, '2026-09-30T16:15:00Z', '2026-10-01T16:15:00Z', '', '${path.join(root, "gone.jsonl")}'),
  ('${CHARLIE}', 'Charlie', 'codex', 'local', 'completed', NULL, 'fx-codex', '2026-10-01T08:00:00Z', '2026-10-05T06:00:00Z', '', '${charlieRollout}'),
  ('${DELTA}', 'Delta', 'codex', 'local', 'completed', NULL, 'fx-codex-old', '2026-10-03T08:00:00Z', '2026-10-03T09:00:00Z', '', '${path.join(root, "gone-too.jsonl")}'),
  ('${ECHO}', 'Echo', 'claude', 'src_win', 'completed', NULL, NULL, '2026-10-01T00:00:00Z', '2026-10-01T01:00:00Z', '2026-10-01T01:00:00Z', '${echoTranscript}'),
  ('${FOXTROT}', 'Foxtrot', 'claude', 'src_win', 'active', NULL, NULL, '2026-10-01T00:00:00Z', NULL, '', '${foxtrotTranscript}');
INSERT INTO token_usage
  (session_id, model, context_size, input_tokens, output_tokens, cache_read_tokens,
   cache_write_tokens, baseline_input) VALUES
  ('${ALPHA}', 'fx-claude-a', 'short', 1700, 150, 15000, 250, 0),
  ('${ALPHA}', 'fx-claude-b', 'short', 70, 8, 500, 50, 10),
  ('${BRAVO}', 'fx-claude-c', 'short', 1000, 100, 0, 0, 0),
  ('${CHARLIE}', 'fx-codex', 'short', 750, 130, 2400, 0, 0),
  ('${CHARLIE}', 'fx-codex', 'long', 2400, 1, 297600, 0, 0),
  ('${DELTA}', 'fx-codex-old', 'short', 400, 25, 350, 0, 0),
  ('${ECHO}', 'fx-win-e', 'short', 500, 0, 0, 0, 0),
  ('${FOXTROT}', 'fx-win-f', 'short', 100, 0, 0, 0, 0)`);

/*
 * Hand-computed expectations. One line per dated record the endpoint must produce:
 * instant (UTC), input, output, cache_read, cache_write. "R" lines are the part of
 * the database totals that no log explains; the endpoint dates them at the session
 * start and reports them as estimated.
 *
 * Alpha (Claude, local; fx-claude-a, started 2026-09-30T16:15Z; db 1700/150/15000/250)
 *   R  09-30T16:15   200    0      0    50    db minus the five calls below
 *   r3 09-30T16:30   300   30   3000     0
 *   r4 09-30T17:30   400   40   4000     0
 *   r1 10-04T15:30   100   10   1000   200
 *   r2 10-04T16:59   200   20   2000     0    msg_r2 is written twice: last usage, first time
 *   r5 10-05T04:30   500   50   5000     0
 * Alpha's subagent (fx-claude-b; db 70 + baseline 10 = 80 input, 8 output, 500, 50)
 *   s1 10-04T18:00    50    5    500    50
 *   s2 10-05T05:00    30    3      0     0
 * Bravo (Claude, src_fx; fx-claude-c; db 1000/100; transcript file missing)
 *   R  09-30T16:15  1000  100      0     0
 * Charlie (Codex, local; fx-codex; db short 750/130/2400, long 2400/1/297600)
 *   R  10-01T08:00    50    0      0     0    short row minus c1 + c2 + c3 (700/130/2400)
 *   c1 10-02T09:15   400   40    600     0    1000 total - 600 cached
 *   c2 10-02T10:20   200   50   1800     0    (3000 - 1000) - (2400 - 600) cached
 *   c3 10-05T04:45   100   40      0     0    (3100 - 3000) - 0 cached; the 09:16 repeat adds 0
 *   c4 10-05T05:30  2400    1 297600     0    300000 - 2400 cached; 300000 > 272000 -> long row
 * Delta (Codex, local; fx-codex-old; db 400/25/350; compressed archive only)
 *   R  10-03T08:00     0    0     50     0    350 cached - 300 in the archive
 *   d1 10-03T08:30   400   20    100     0    last_token_usage: 500 - 100 cached
 *   d2 10-03T08:45     0    5    200     0    last_token_usage: 200 - 200 cached; the
 *                                           08:46 line repeats it and adds nothing
 * Echo / Foxtrot (Claude, src_win; one call each, logged long after the session start)
 *   e  10-06T10:00   500    0      0     0
 *   f  10-06T11:00   100    0      0     0
 *
 * Per model (input, output, cache_read, cache_write) = tokens, estimated:
 *   fx-codex      (3150, 131, 300000,   0) = 303281,     50   short + long rows of Charlie
 *   fx-claude-a   (1700, 150,  15000, 250) =  17100,    250
 *   fx-claude-c   (1000, 100,      0,   0) =   1100,   1100
 *   fx-codex-old  ( 400,  25,    350,   0) =    775,     50
 *   fx-claude-b   (  80,   8,    500,  50) =    638,      0
 *   fx-win-e      ( 500,   0,      0,   0) =    500
 *   fx-win-f      ( 100,   0,      0,   0) =    100
 *   TOTAL         (6930, 414, 315850, 300) = 323494,   1450
 */
const TOTAL_TOKENS = [6930, 414, 315850, 300];

let server;
let base;
before(async () => {
  server = await startServer(createApp(), 0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  server.closeAllConnections();
  await once(server, "close");
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const get = async (params) => {
  const response = await fetch(`${base}/api/analytics?${new URLSearchParams(params)}`);
  assert.equal(response.status, 200);
  return response.json();
};
const MODEL_FIELDS = [
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "cache_write_tokens",
  "tokens",
  "estimated_tokens",
];
// [provider/model, input, output, cache_read, cache_write, tokens, estimated]
const modelRows = (data) =>
  data.tokens_by_model.map((row) => [
    `${row.provider}/${row.model}`,
    ...MODEL_FIELDS.map((field) => row[field]),
  ]);
// { "<bucket> provider/model": [input, output, cache_read, cache_write, tokens, estimated] }
const modelCells = (rows) =>
  Object.fromEntries(
    rows.map(([date, row]) => [
      `${date} ${row.provider}/${row.model}`,
      MODEL_FIELDS.map((field) => row[field]),
    ])
  );
const bucketTokens = (data) => data.series.tokens.map((point) => [point.date, point.tokens]);
const bucketEstimated = (data) =>
  data.series.tokens
    .filter((point) => point.estimated_tokens > 0)
    .map((point) => [point.date, point.estimated_tokens]);

it("totals, per-model rows and estimated tokens equal the logs plus each session's remainder", async () => {
  const data = await get({ tz_offset: "0" });
  assert.deepEqual(data.tokens, {
    total_input: 6930,
    total_output: 414,
    total_cache_read: 315850,
    total_cache_write: 300,
  });
  assert.equal(data.estimated_tokens, 1450);
  // Sorted by tokens, descending; Charlie's short and long rows share one model.
  assert.deepEqual(modelRows(data), [
    ["codex/fx-codex", 3150, 131, 300000, 0, 303281, 50],
    ["claude/fx-claude-a", 1700, 150, 15000, 250, 17100, 250],
    ["claude/fx-claude-c", 1000, 100, 0, 0, 1100, 1100],
    ["codex/fx-codex-old", 400, 25, 350, 0, 775, 50],
    ["claude/fx-claude-b", 80, 8, 500, 50, 638, 0],
    ["claude/fx-win-e", 500, 0, 0, 0, 500, 0],
    ["claude/fx-win-f", 100, 0, 0, 0, 100, 0],
  ]);
});

it("day and hour buckets carry each model's input, output, cache_read and cache_write", async () => {
  // UTC days. A day holds R + r3 + r4 = 250 + 3330 + 4440 = 8020 for fx-claude-a; 10-04 holds
  // r1 + r2 = 100+200, 10+20, 1000+2000, 200 for fx-claude-a and s1 for fx-claude-b, etc.
  const day = await get({ tz_offset: "0" });
  assert.deepEqual(modelCells(day.daily_token_breakdown.map((row) => [row.date, row])), {
    "2026-09-30 claude/fx-claude-a": [900, 70, 7000, 50, 8020, 250],
    "2026-09-30 claude/fx-claude-c": [1000, 100, 0, 0, 1100, 1100],
    "2026-10-01 codex/fx-codex": [50, 0, 0, 0, 50, 50],
    "2026-10-02 codex/fx-codex": [600, 90, 2400, 0, 3090, 0],
    "2026-10-03 codex/fx-codex-old": [400, 25, 350, 0, 775, 50],
    "2026-10-04 claude/fx-claude-a": [300, 30, 3000, 200, 3530, 0],
    "2026-10-04 claude/fx-claude-b": [50, 5, 500, 50, 605, 0],
    "2026-10-05 claude/fx-claude-a": [500, 50, 5000, 0, 5550, 0],
    "2026-10-05 claude/fx-claude-b": [30, 3, 0, 0, 33, 0],
    "2026-10-05 codex/fx-codex": [2500, 41, 297600, 0, 300141, 0],
    "2026-10-06 claude/fx-win-e": [500, 0, 0, 0, 500, 0],
    "2026-10-06 claude/fx-win-f": [100, 0, 0, 0, 100, 0],
  });
  const hour = await get({ tz_offset: "0", granularity: "hour" });
  assert.deepEqual(
    hour.series.tokens.map((point) => [point.date, point.tokens, point.estimated_tokens]),
    [
      ["2026-09-30T16:00", 4680, 1350],
      ["2026-09-30T17:00", 4440, 0],
      ["2026-10-01T08:00", 50, 50],
      ["2026-10-02T09:00", 1040, 0],
      ["2026-10-02T10:00", 2050, 0],
      ["2026-10-03T08:00", 775, 50],
      ["2026-10-04T15:00", 1310, 0],
      ["2026-10-04T16:00", 2220, 0],
      ["2026-10-04T18:00", 605, 0],
      ["2026-10-05T04:00", 5690, 0],
      ["2026-10-05T05:00", 300034, 0],
      ["2026-10-06T10:00", 500, 0],
      ["2026-10-06T11:00", 100, 0],
    ]
  );
  assert.deepEqual(
    modelCells(
      hour.series.tokens.flatMap((point) => point.breakdown.map((row) => [point.date, row]))
    ),
    {
      "2026-09-30T16:00 claude/fx-claude-a": [500, 30, 3000, 50, 3580, 250],
      "2026-09-30T16:00 claude/fx-claude-c": [1000, 100, 0, 0, 1100, 1100],
      "2026-09-30T17:00 claude/fx-claude-a": [400, 40, 4000, 0, 4440, 0],
      "2026-10-01T08:00 codex/fx-codex": [50, 0, 0, 0, 50, 50],
      "2026-10-02T09:00 codex/fx-codex": [400, 40, 600, 0, 1040, 0],
      "2026-10-02T10:00 codex/fx-codex": [200, 50, 1800, 0, 2050, 0],
      "2026-10-03T08:00 codex/fx-codex-old": [400, 25, 350, 0, 775, 50],
      "2026-10-04T15:00 claude/fx-claude-a": [100, 10, 1000, 200, 1310, 0],
      "2026-10-04T16:00 claude/fx-claude-a": [200, 20, 2000, 0, 2220, 0],
      "2026-10-04T18:00 claude/fx-claude-b": [50, 5, 500, 50, 605, 0],
      "2026-10-05T04:00 claude/fx-claude-a": [500, 50, 5000, 0, 5550, 0],
      "2026-10-05T04:00 codex/fx-codex": [100, 40, 0, 0, 140, 0],
      "2026-10-05T05:00 claude/fx-claude-b": [30, 3, 0, 0, 33, 0],
      "2026-10-05T05:00 codex/fx-codex": [2400, 1, 297600, 0, 300001, 0],
      "2026-10-06T10:00 claude/fx-win-e": [500, 0, 0, 0, 500, 0],
      "2026-10-06T11:00 claude/fx-win-f": [100, 0, 0, 0, 100, 0],
    }
  );
});

it("bucket labels follow tz_offset and time_zone for hour, day, week and month", async () => {
  // Bucket label -> tokens for each zone. Singapore is UTC+8, Chicago is UTC-5 (CDT) on
  // every fixture date. Both offsets are whole hours, so hour buckets only change label.
  // Day buckets: +8 moves Alpha's R, r3, r4 (16:15-17:30Z) and Bravo's R from 09-30 to
  // 10-01, r2 (16:59Z -> 00:59) from 10-04 to 10-05, so 10-01 = 8020 + 1100 + R of Charlie
  // 50 = 9170. -5 keeps 09-30 but moves r5 (04:30Z -> 23:30) and c3 (23:45) from 10-05
  // back to 10-04: 4135 + 5550 + 140 = 9825. Weeks start on Monday.
  const labels = {
    utc: {
      hour: [
        ["2026-09-30T16:00", 4680],
        ["2026-09-30T17:00", 4440],
        ["2026-10-01T08:00", 50],
        ["2026-10-02T09:00", 1040],
        ["2026-10-02T10:00", 2050],
        ["2026-10-03T08:00", 775],
        ["2026-10-04T15:00", 1310],
        ["2026-10-04T16:00", 2220],
        ["2026-10-04T18:00", 605],
        ["2026-10-05T04:00", 5690],
        ["2026-10-05T05:00", 300034],
        ["2026-10-06T10:00", 500],
        ["2026-10-06T11:00", 100],
      ],
      day: [
        ["2026-09-30", 9120],
        ["2026-10-01", 50],
        ["2026-10-02", 3090],
        ["2026-10-03", 775],
        ["2026-10-04", 4135],
        ["2026-10-05", 305724],
        ["2026-10-06", 600],
      ],
      week: [
        ["2026-09-28", 17170],
        ["2026-10-05", 306324],
      ],
      month: [
        ["2026-09", 9120],
        ["2026-10", 314374],
      ],
    },
    singapore: {
      hour: [
        ["2026-10-01T00:00", 4680],
        ["2026-10-01T01:00", 4440],
        ["2026-10-01T16:00", 50],
        ["2026-10-02T17:00", 1040],
        ["2026-10-02T18:00", 2050],
        ["2026-10-03T16:00", 775],
        ["2026-10-04T23:00", 1310],
        ["2026-10-05T00:00", 2220],
        ["2026-10-05T02:00", 605],
        ["2026-10-05T12:00", 5690],
        ["2026-10-05T13:00", 300034],
        ["2026-10-06T18:00", 500],
        ["2026-10-06T19:00", 100],
      ],
      day: [
        ["2026-10-01", 9170],
        ["2026-10-02", 3090],
        ["2026-10-03", 775],
        ["2026-10-04", 1310],
        ["2026-10-05", 308549],
        ["2026-10-06", 600],
      ],
      week: [
        ["2026-09-28", 14345],
        ["2026-10-05", 309149],
      ],
      month: [["2026-10", 323494]],
    },
    chicago: {
      hour: [
        ["2026-09-30T11:00", 4680],
        ["2026-09-30T12:00", 4440],
        ["2026-10-01T03:00", 50],
        ["2026-10-02T04:00", 1040],
        ["2026-10-02T05:00", 2050],
        ["2026-10-03T03:00", 775],
        ["2026-10-04T10:00", 1310],
        ["2026-10-04T11:00", 2220],
        ["2026-10-04T13:00", 605],
        ["2026-10-04T23:00", 5690],
        ["2026-10-05T00:00", 300034],
        ["2026-10-06T05:00", 500],
        ["2026-10-06T06:00", 100],
      ],
      day: [
        ["2026-09-30", 9120],
        ["2026-10-01", 50],
        ["2026-10-02", 3090],
        ["2026-10-03", 775],
        ["2026-10-04", 9825],
        ["2026-10-05", 300034],
        ["2026-10-06", 600],
      ],
      week: [
        ["2026-09-28", 22860],
        ["2026-10-05", 300634],
      ],
      month: [
        ["2026-09", 9120],
        ["2026-10", 314374],
      ],
    },
  };
  // Where the remainders are estimated: Alpha 250 + Bravo 1100 at 2026-09-30T16:15Z,
  // Charlie 50 at 2026-10-01T08:00Z, Delta 50 at 2026-10-03T08:00Z — the session starts.
  const estimated = {
    utc: {
      hour: [
        ["2026-09-30T16:00", 1350],
        ["2026-10-01T08:00", 50],
        ["2026-10-03T08:00", 50],
      ],
      day: [
        ["2026-09-30", 1350],
        ["2026-10-01", 50],
        ["2026-10-03", 50],
      ],
      week: [["2026-09-28", 1450]],
      month: [
        ["2026-09", 1350],
        ["2026-10", 100],
      ],
    },
    singapore: {
      hour: [
        ["2026-10-01T00:00", 1350],
        ["2026-10-01T16:00", 50],
        ["2026-10-03T16:00", 50],
      ],
      day: [
        ["2026-10-01", 1400],
        ["2026-10-03", 50],
      ],
      week: [["2026-09-28", 1450]],
      month: [["2026-10", 1450]],
    },
    chicago: {
      hour: [
        ["2026-09-30T11:00", 1350],
        ["2026-10-01T03:00", 50],
        ["2026-10-03T03:00", 50],
      ],
      day: [
        ["2026-09-30", 1350],
        ["2026-10-01", 50],
        ["2026-10-03", 50],
      ],
      week: [["2026-09-28", 1450]],
      month: [
        ["2026-09", 1350],
        ["2026-10", 100],
      ],
    },
  };
  // tz_offset is the getTimezoneOffset() value, i.e. minutes behind UTC: -480 is Singapore,
  // 300 is Chicago while DST is on.
  for (const [params, zone] of [
    [{ tz_offset: "0" }, "utc"],
    [{ tz_offset: "-480" }, "singapore"],
    [{ time_zone: "Asia/Singapore" }, "singapore"],
    [{ time_zone: "America/Chicago" }, "chicago"],
    [{ tz_offset: "300" }, "chicago"],
  ]) {
    for (const granularity of ["hour", "day", "week", "month"]) {
      const where = `${JSON.stringify(params)} ${granularity}`;
      const data = await get({ ...params, granularity });
      assert.equal(data.series.granularity, granularity, where);
      assert.deepEqual(bucketTokens(data), labels[zone][granularity], where);
      assert.deepEqual(bucketEstimated(data), estimated[zone][granularity], where);
      assert.deepEqual(
        [...Object.values(data.tokens), data.estimated_tokens],
        [...TOTAL_TOKENS, 1450],
        `${where}: totals do not depend on the zone or the granularity`
      );
      if (granularity === "day") {
        assert.deepEqual(
          data.daily_tokens,
          data.series.tokens.map(({ date, tokens, estimated_tokens }) => ({
            date,
            tokens,
            estimated_tokens,
          })),
          `${where}: daily_tokens repeats the day series`
        );
      }
    }
  }
});

it("from/to keep only calls inside [from, to) and skip sessions that ended before from", async () => {
  // Alpha's r1 sits exactly on `from`.
  const evening = { from: "2026-10-04T15:30:00Z", to: "2026-10-05T00:00:00Z", tz_offset: "0" };
  // Inside: r1 + r2 + s1 = (100+200+50, 10+20+5, 1000+2000+500, 200+50). Alpha's remainder
  // is dated 2026-09-30 and every other record of every other session is outside.
  const inside = await get(evening);
  assert.deepEqual(inside.tokens, {
    total_input: 350,
    total_output: 35,
    total_cache_read: 3500,
    total_cache_write: 250,
  });
  assert.equal(inside.estimated_tokens, 0);
  assert.deepEqual(inside.daily_tokens, [
    { date: "2026-10-04", tokens: 4135, estimated_tokens: 0 },
  ]);
  // r1 + r2 for fx-claude-a = (300, 30, 3000, 200), s1 for fx-claude-b.
  assert.deepEqual(modelRows(inside), [
    ["claude/fx-claude-a", 300, 30, 3000, 200, 3530, 0],
    ["claude/fx-claude-b", 50, 5, 500, 50, 605, 0],
  ]);
  // The window is a pair of instants: the same tokens, local day labels.
  const singapore = await get({ ...evening, tz_offset: "-480" });
  assert.deepEqual(singapore.tokens, inside.tokens);
  assert.deepEqual(singapore.daily_tokens, [
    { date: "2026-10-04", tokens: 1310, estimated_tokens: 0 },
    { date: "2026-10-05", tokens: 2825, estimated_tokens: 0 },
  ]);
  // Nothing of Bravo is inside the window.
  const bravo = await get({ ...evening, sources: "src_fx" });
  assert.deepEqual(
    [
      bravo.tokens,
      bravo.estimated_tokens,
      bravo.series.tokens,
      bravo.tokens_by_model,
      bravo.daily_tokens,
    ],
    [{ total_input: 0, total_output: 0, total_cache_read: 0, total_cache_write: 0 }, 0, [], [], []]
  );
  // `to` is exclusive: Charlie's c4 sits exactly on `to` and is left out; c3 is kept.
  const codex = await get({
    from: "2026-10-05T00:00:00Z",
    to: "2026-10-05T05:30:00Z",
    sources: "local",
    providers: "codex",
    tz_offset: "0",
  });
  assert.deepEqual(codex.tokens, {
    total_input: 100,
    total_output: 40,
    total_cache_read: 0,
    total_cache_write: 0,
  });
  assert.equal(codex.estimated_tokens, 0);
  assert.deepEqual(codex.daily_tokens, [{ date: "2026-10-05", tokens: 140, estimated_tokens: 0 }]);
  // Echo ended on 2026-10-01, so its log is not re-read although it holds a later call;
  // the still-active Foxtrot is read.
  const since = { from: "2026-10-06T00:00:00Z", sources: "src_win", tz_offset: "0" };
  assert.deepEqual(modelRows(await get(since)), [["claude/fx-win-f", 100, 0, 0, 0, 100, 0]]);
  assert.deepEqual(modelRows(await get({ sources: "src_win", tz_offset: "0" })), [
    ["claude/fx-win-e", 500, 0, 0, 0, 500, 0],
    ["claude/fx-win-f", 100, 0, 0, 0, 100, 0],
  ]);
});

it("sources and providers narrow every figure and add up to the unfiltered total", async () => {
  // [input, output, cache_read, cache_write, estimated], sessions:
  //   local   = Alpha (1780/158/15500/300) + Charlie (3150/131/300000/0) + Delta (400/25/350/0)
  //   src_fx  = Bravo, src_win = Echo + Foxtrot
  //   claude  = Alpha + Bravo + Echo + Foxtrot, codex = Charlie + Delta
  const figures = (data) => [
    ...Object.values(data.tokens),
    data.estimated_tokens,
    data.overview.total_sessions,
  ];
  const all = await get({ tz_offset: "0" });
  assert.deepEqual(figures(all), [6930, 414, 315850, 300, 1450, 6]);
  const sums = { sources: [0, 0, 0, 0, 0, 0], providers: [0, 0, 0, 0, 0, 0] };
  for (const [filter, expected] of [
    [{ sources: "local" }, [5330, 314, 315850, 300, 350, 3]],
    [{ sources: "src_fx" }, [1000, 100, 0, 0, 1100, 1]],
    [{ sources: "src_win" }, [600, 0, 0, 0, 0, 2]],
    [{ providers: "claude" }, [3380, 258, 15500, 300, 1350, 4]],
    [{ providers: "codex" }, [3550, 156, 300350, 0, 100, 2]],
  ]) {
    const data = await get({ ...filter, tz_offset: "0" });
    assert.deepEqual(figures(data), expected, JSON.stringify(filter));
    const [key] = Object.keys(filter);
    sums[key] = sums[key].map((sum, index) => sum + expected[index]);
  }
  assert.deepEqual(sums.sources, figures(all));
  assert.deepEqual(sums.providers, figures(all));
});
