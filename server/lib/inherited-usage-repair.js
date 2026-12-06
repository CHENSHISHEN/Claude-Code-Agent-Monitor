/**
 * @file One-time repair of token totals that count usage a session inherited
 * from the one it was resumed or forked from. Earlier builds stored a resumed
 * Codex rollout's whole opening snapshot, which carries what the thread's
 * earlier segments had already used, and every usage record Claude Code copies
 * into a resumed or forked session. Live ingestion cannot heal those rows: Codex
 * deltas are append-only, and a finished Claude session never parses again.
 *
 * Codex cursors flagged by the schema migration are corrected in place — the
 * inherited amount leaves the bucket the opening snapshot landed in and the
 * call the rollout actually made enters it — so sessions outside the rule are
 * never touched. Claude sessions whose transcript carries copied usage are
 * re-derived from that transcript, as the earlier token repair does.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const fs = require("node:fs");
const path = require("node:path");
const { getCodexHome, findCompressedCodexRollouts } = require("./codex-home");
const { codexTokenDelta } = require("./codex-token-accounting");
const { readCodexOpeningSnapshot, isInheritedUsageEntry } = require("./token-usage");
const { createTranscriptReadStream } = require("./snapshot-store");
const {
  listProjectTranscripts,
  resolveTranscriptPath,
  reconcileTokens,
} = require("../../scripts/import-history");

const INHERITED_MARKER = '"requestSessionId"';

/** The token_usage column, and its compaction baseline, behind each delta category. */
const COLUMNS = [
  ["input", "input_tokens", "baseline_input"],
  ["cached", "cache_read_tokens", "baseline_cache_read"],
  ["write", "cache_write_tokens", "baseline_cache_write"],
  ["output", "output_tokens", "baseline_output"],
];
const BUCKET_FILTER =
  "session_id = ? AND model = ? AND speed = ? AND inference_geo = 'global' " +
  "AND service_tier = 'standard' AND context_size = ?";

/** Keep the pre-repair rows recoverable with plain SQL. Safe to drop. */
function snapshotTokenUsage(db) {
  // This specific DDL copies token rows and never changes events or their
  // triggers. Admit a trusted counter BEFORE it inside the same write
  // transaction, so external DDL cannot be silently blessed.
  db.transaction(() => {
    const { trustedGlobalEventCount } = require("./global-event-count");
    const trustedBeforeSnapshot = trustedGlobalEventCount(db) !== null;
    db.exec("CREATE TABLE IF NOT EXISTS token_usage_pre_repair_v3 AS SELECT * FROM token_usage");
    if (trustedBeforeSnapshot)
      db.prepare("UPDATE monitor_event_count SET schema_version = ? WHERE singleton = 1").run(
        db.pragma("schema_version", { simple: true })
      );
  })();
}

/**
 * The rollout an ingest cursor points at. Codex compresses a finished rollout
 * in place, which leaves the cursor's path without its `.zst` suffix.
 */
function rolloutFile(cursorPath, archives) {
  if (fs.existsSync(cursorPath)) return cursorPath;
  const stem = path.basename(cursorPath).replace(/\.zst$/, "");
  const thread = /([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:_[a-f0-9-]{36})?\.jsonl$/.exec(
    stem
  )?.[1];
  return (
    (archives.get(thread?.toLowerCase()) || []).find(
      (file) => path.basename(file) === `${stem}.zst`
    ) || null
  );
}

/**
 * Every flagged Codex cursor whose opening snapshot added inherited usage,
 * with the inherited amount and the call the rollout itself made. Files are
 * read here, outside the write transaction; a rollout that cannot be read
 * stays flagged for a later pass.
 *
 * Returns { plans, examined, unreadable }, where `examined` lists the cursors
 * whose opening is settled, whether or not it needed a correction.
 */
async function planCodexRepairs(db, codexHome) {
  const cursors = db
    .prepare(
      `SELECT g.transcript_path, g.session_id, s.model FROM codex_ingest_state g
       LEFT JOIN sessions s ON s.id = g.session_id
       WHERE g.opening_unrepaired = 1`
    )
    .all();
  const archives = codexHome ? findCompressedCodexRollouts(codexHome) : new Map();
  const plans = [];
  const examined = [];
  for (const cursor of cursors) {
    const file = rolloutFile(cursor.transcript_path, archives);
    if (!file) continue;
    let opening;
    try {
      opening = await readCodexOpeningSnapshot(file, cursor.model);
    } catch {
      continue;
    }
    // A rollout that records no usage snapshot yet added nothing to revisit.
    examined.push(cursor.transcript_path);
    if (!opening) continue;
    const inherited = codexTokenDelta(opening.total);
    const own = codexTokenDelta(
      Number.isFinite(opening.last?.input_tokens) && Number.isFinite(opening.last?.output_tokens)
        ? opening.last
        : opening.total
    );
    if (
      inherited.context === own.context &&
      COLUMNS.every(([category]) => inherited[category] === own[category])
    )
      continue;
    plans.push({
      cursor: cursor.transcript_path,
      sessionId: cursor.session_id,
      model: opening.model || "unknown",
      speed: opening.speed,
      inherited,
      own,
    });
  }
  return { plans, examined, unreadable: cursors.length - examined.length };
}

/**
 * Apply the planned Codex corrections in one transaction, so a crash retries
 * whole. A bucket that no longer holds its opening's whole inherited amount
 * (its session was rebuilt since) cannot give it back cleanly: that cursor is
 * left flagged and its session untouched.
 */
function repairCodexTotals(dbModule, { plans, examined }) {
  const { db, stmts } = dbModule;
  const bucketOf = (plan) => [plan.sessionId, plan.model, plan.speed, plan.inherited.context];
  const held = db.prepare(
    `SELECT ${COLUMNS.map(([, column, baseline]) => `${column} + ${baseline} AS ${column}`).join(", ")}
     FROM token_usage WHERE ${BUCKET_FILTER}`
  );
  // Lower the effective value (column + baseline), taking from the column first.
  const take = db.prepare(
    `UPDATE token_usage SET ${COLUMNS.map(
      ([category, column, baseline]) =>
        `${column} = MAX(0, ${column} - ?), ` +
        `${baseline} = MAX(0, ${baseline} - MAX(0, ? - ${column}))`
    ).join(", ")}
     WHERE ${BUCKET_FILTER}`
  );
  // What is left of a bucket once its only usage leaves: nothing to keep.
  const dropEmpty = db.prepare(
    `DELETE FROM token_usage WHERE ${BUCKET_FILTER} AND ${[
      ...COLUMNS.map(([, column, baseline]) => `${column} + ${baseline}`),
      "cache_write_1h_tokens + baseline_cache_write_1h",
      "web_search_requests + baseline_web_search",
      "web_fetch_requests + baseline_web_fetch",
      "code_execution_requests + baseline_code_execution",
    ].join(" + ")} = 0`
  );
  const markExamined = db.prepare(
    "UPDATE codex_ingest_state SET opening_unrepaired = 0 WHERE transcript_path = ?"
  );
  let corrected = 0;
  let unsettled = new Set();
  db.transaction(() => {
    const ready = plans.filter((plan) => {
      const bucket = held.get(...bucketOf(plan));
      return (
        bucket && COLUMNS.every(([category, column]) => bucket[column] >= plan.inherited[category])
      );
    });
    if (ready.length) snapshotTokenUsage(db);
    for (const plan of ready) {
      const inherited = COLUMNS.flatMap(([category]) => [
        plan.inherited[category],
        plan.inherited[category],
      ]);
      take.run(...inherited, ...bucketOf(plan));
      dropEmpty.run(...bucketOf(plan));
      stmts.upsertCodexTokenDelta.run(
        plan.sessionId,
        plan.model,
        plan.speed,
        plan.own.context,
        plan.own.input,
        plan.own.output,
        plan.own.cached,
        plan.own.write
      );
      corrected++;
    }
    unsettled = new Set(plans.filter((plan) => !ready.includes(plan)).map((plan) => plan.cursor));
    for (const transcriptPath of examined)
      if (!unsettled.has(transcriptPath)) markExamined.run(transcriptPath);
  })();
  return { corrected, unsettled: unsettled.size };
}

/** Whether a transcript holds usage Claude Code copied in from another session. */
async function carriesInheritedUsage(file) {
  const isCopiedUsage = (line) => {
    if (!line.includes(INHERITED_MARKER) || !line.includes('"usage"')) return false;
    try {
      const entry = JSON.parse(line);
      return (
        entry?.type === "assistant" && Boolean(entry.message?.usage) && isInheritedUsageEntry(entry)
      );
    } catch {
      return false;
    }
  };
  let tail = "";
  for await (const chunk of createTranscriptReadStream(file)) {
    const text = tail + chunk;
    tail = "";
    let start = 0;
    for (let newline = text.indexOf("\n"); newline !== -1; newline = text.indexOf("\n", start)) {
      if (isCopiedUsage(text.slice(start, newline))) return true;
      start = newline + 1;
    }
    tail = text.slice(start);
  }
  return isCopiedUsage(tail);
}

/** Stored Claude sessions with usage whose transcript carries copied usage. */
async function inheritedClaudeSessions(db) {
  const transcripts = listProjectTranscripts();
  const candidates = db
    .prepare(
      `SELECT s.id, s.transcript_path FROM sessions s
       WHERE s.provider = 'claude'
         AND EXISTS (SELECT 1 FROM token_usage tu WHERE tu.session_id = s.id)`
    )
    .all();
  const affected = new Set();
  for (const { id, transcript_path } of candidates) {
    const file = resolveTranscriptPath(transcripts, id, transcript_path);
    if (!file) continue;
    try {
      if (await carriesInheritedUsage(file)) affected.add(id);
    } catch {
      /* an unreadable transcript leaves its session as it is */
    }
  }
  return affected;
}

/**
 * Run the repair. Returns how many Codex and Claude sessions it corrected and
 * how many Codex rollouts it could not settle (`unreadable`); a repeated run
 * changes nothing.
 */
async function repairInheritedUsage(dbModule, { codexHome = getCodexHome() } = {}) {
  const { db } = dbModule;
  const plan = await planCodexRepairs(db, codexHome);
  const { corrected: codexSessions, unsettled } = repairCodexTotals(dbModule, plan);
  const affected = await inheritedClaudeSessions(db);
  if (affected.size) {
    snapshotTokenUsage(db);
    await reconcileTokens(dbModule, { all: true, resetBaselines: true, only: affected });
  }
  return {
    codexSessions,
    claudeSessions: affected.size,
    unreadable: plan.unreadable + unsettled,
  };
}

module.exports = { repairInheritedUsage };
