/**
 * @file Shared helpers for normalizing Claude transcript `usage` records into
 * per-bucket token tallies. Used by BOTH ingestion paths — the live server-side
 * parser (`server/lib/transcript-cache.js`) and the history importer
 * (`scripts/import-history.js`) — so the two stay in lockstep.
 *
 * A "bucket" is the unit cost is computed against: tokens are grouped by
 * (model, speed, inference_geo, service_tier) because those four dimensions
 * change the per-token RATE (fast mode, US data residency, Batch API). The
 * dimensions are normalized to the small set of values that actually move
 * price; anything unknown collapses to the standard/global default so old
 * transcripts (which lack `speed` / `inference_geo` / `cache_creation`
 * breakdown / `server_tool_use`) price exactly as they did before.
 *
 * Usage a session inherited from the one it was resumed or forked from is
 * never this session's to count: Claude Code copies that history into the new
 * transcript (stamping each copied entry with the original `requestSessionId`),
 * and a resumed Codex rollout opens with the thread's cumulative counters.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const fs = require("node:fs");
const { createTranscriptReadStream } = require("./snapshot-store");
const { codexTokenDelta, codexEventSpeed } = require("./codex-token-accounting");

// Separator for composite bucket keys — U+0001 (SOH) cannot occur in a model id.
const BUCKET_SEP = String.fromCharCode(1);

/** Pricing-relevant speed. Anything other than the fast research-preview tier is standard. */
function normalizeSpeed(usage) {
  return usage && usage.speed === "fast" ? "fast" : "standard";
}

/**
 * Pricing-relevant inference geography. Only US-pinned routing carries the 1.1x
 * data-residency premium; "global", "not_available", and absent all map to the
 * standard "global" rate.
 */
function normalizeGeo(usage) {
  return usage && usage.inference_geo === "us" ? "us" : "global";
}

/** Pricing-relevant service tier. Only "batch" changes the rate (50% off). */
function normalizeTier(usage) {
  return usage && usage.service_tier === "batch" ? "batch" : "standard";
}

/** Composite bucket key — stable string usable as an object property. */
function bucketKey(model, speed, geo, tier) {
  return [model, speed, geo, tier].join(BUCKET_SEP);
}

/** A zeroed bucket carrying its four pricing dimensions. */
function emptyBucket(model, speed, geo, tier) {
  return {
    model,
    speed,
    geo,
    tier,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0, // TOTAL ephemeral cache-creation tokens (5m + 1h)
    cacheWrite1h: 0, // subset of cacheWrite that is the 1h tier; 5m = cacheWrite - cacheWrite1h
    webSearch: 0, // server_tool_use.web_search_requests (billed per 1k)
    webFetch: 0, // server_tool_use.web_fetch_requests (free; tracked for visibility)
    codeExec: 0, // server_tool_use.code_execution_requests (time-billed; estimated)
  };
}

/**
 * Whether a transcript entry was copied from the session this one was resumed
 * or forked from. Claude Code rewrites `sessionId` on the copied entries but
 * leaves the id of the session that actually made the request; entries the
 * session wrote itself carry no foreign id. Every path that counts usage
 * (live parsing, history import, dated reads) applies this one predicate so
 * their totals stay in lockstep.
 */
function isInheritedUsageEntry(entry) {
  const { sessionId, requestSessionId } = entry || {};
  return (
    typeof requestSessionId === "string" &&
    requestSessionId.length > 0 &&
    typeof sessionId === "string" &&
    sessionId.length > 0 &&
    requestSessionId !== sessionId
  );
}

/**
 * Pull the numeric token / request fields out of a single `usage` record.
 * Tolerant of the older shape: when `cache_creation` breakdown is absent the
 * whole cache-write amount is treated as 5m (cacheWrite1h = 0), and a missing
 * `server_tool_use` yields zero tool requests.
 */
function extractUsageFields(usage) {
  if (!usage || typeof usage !== "object") {
    return {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cacheWrite1h: 0,
      webSearch: 0,
      webFetch: 0,
      codeExec: 0,
    };
  }
  const cc =
    usage.cache_creation && typeof usage.cache_creation === "object" ? usage.cache_creation : null;
  const ephem5m = cc ? cc.ephemeral_5m_input_tokens || 0 : 0;
  const ephem1h = cc ? cc.ephemeral_1h_input_tokens || 0 : 0;
  // Prefer the explicit total; fall back to the breakdown sum when only that is present.
  const cacheWrite =
    usage.cache_creation_input_tokens != null
      ? usage.cache_creation_input_tokens || 0
      : ephem5m + ephem1h;
  // Never let the 1h subset exceed the recorded total (guards malformed records).
  const cacheWrite1h = Math.min(ephem1h, cacheWrite);
  const stu =
    usage.server_tool_use && typeof usage.server_tool_use === "object"
      ? usage.server_tool_use
      : null;
  return {
    input: usage.input_tokens || 0,
    output: usage.output_tokens || 0,
    cacheRead: usage.cache_read_input_tokens || 0,
    cacheWrite,
    cacheWrite1h,
    webSearch: stu ? stu.web_search_requests || 0 : 0,
    webFetch: stu ? stu.web_fetch_requests || 0 : 0,
    codeExec: stu ? stu.code_execution_requests || 0 : 0,
  };
}

/** Add the numeric fields of `src` into `target` in place. */
function accumulateBucket(target, src) {
  target.input += src.input || 0;
  target.output += src.output || 0;
  target.cacheRead += src.cacheRead || 0;
  target.cacheWrite += src.cacheWrite || 0;
  target.cacheWrite1h += src.cacheWrite1h || 0;
  target.webSearch += src.webSearch || 0;
  target.webFetch += src.webFetch || 0;
  target.codeExec += src.codeExec || 0;
  return target;
}

/**
 * Default size of the per-message reconciliation window (see
 * `rememberUsageContribution`). A single API response's records are written
 * ADJACENTLY: measured across a 295-transcript corpus, all 13,115 duplicate
 * usage records sat exactly one distinct message.id apart — the span was never
 * greater than 1. A 1000-entry tail window therefore reconciles every real
 * transcript with a ~1000x margin while keeping memory flat on
 * multi-hundred-MiB files. Past the window a message's earlier record can no
 * longer be retracted, which over-counts that one record rather than drifting
 * without bound.
 */
const USAGE_RECONCILE_WINDOW = 1000;

/**
 * Inverse of accumulateBucket. Used to retract a message's earlier usage
 * contribution when a later record for the same message.id carries the
 * final (larger) usage — streaming writes partial usage first. A bucket may
 * go transiently negative when the retracted contribution was counted in a
 * previous incremental parse; the merge step nets it out.
 */
function subtractBucket(target, src) {
  target.input -= src.input || 0;
  target.output -= src.output || 0;
  target.cacheRead -= src.cacheRead || 0;
  target.cacheWrite -= src.cacheWrite || 0;
  target.cacheWrite1h -= src.cacheWrite1h || 0;
  target.webSearch -= src.webSearch || 0;
  target.webFetch -= src.webFetch || 0;
  target.codeExec -= src.codeExec || 0;
  return target;
}

/**
 * Record `contribution` as the usage currently counted for `messageId`, so a
 * later record for the same id can retract it via subtractBucket. Re-inserts
 * on update (Map iterates in insertion order) and evicts the oldest entries
 * past `maxEntries`, keeping the window a bounded tail. Both ingestion paths
 * call this so their reconciliation windows behave identically.
 */
function rememberUsageContribution(
  map,
  messageId,
  contribution,
  maxEntries = USAGE_RECONCILE_WINDOW
) {
  map.delete(messageId);
  map.set(messageId, contribution);
  while (map.size > maxEntries) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  return map;
}

const timedUsageCache = new Map();
const MAX_CALLS_PER_FILE = 20000;
const MAX_CACHED_CALLS = 64000;
const MAX_USAGE_LINE_LENGTH = 2 * 1024 * 1024;
let cachedCalls = 0;

async function* usageLines(file) {
  let pending = "";
  let oversized = false;
  for await (const chunk of createTranscriptReadStream(file)) {
    for (let start = 0; start < chunk.length; ) {
      const newline = chunk.indexOf("\n", start);
      const end = newline === -1 ? chunk.length : newline;
      if (!oversized && pending.length + end - start <= MAX_USAGE_LINE_LENGTH) {
        pending += chunk.slice(start, end);
      } else {
        oversized = true;
        pending = "";
      }
      if (newline === -1) break;
      if (!oversized && pending) yield pending;
      pending = "";
      oversized = false;
      start = newline + 1;
    }
  }
  if (!oversized && pending) yield pending;
}

/** Read recorded call usage from a Claude transcript or a Codex rollout. */
async function readTimedTranscriptUsage(file, provider, defaultModel) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return [];
  const fallbackModel = defaultModel || "unknown";
  const fingerprint = `${provider}:${fallbackModel}:${stat.ino}:${stat.size}:${stat.mtimeMs}`;
  const cached = timedUsageCache.get(file);
  if (cached) {
    timedUsageCache.delete(file);
    if (cached.fingerprint === fingerprint) {
      timedUsageCache.set(file, cached);
      return cached.calls;
    }
    cachedCalls -= cached.calls.length;
  }

  const calls = new Map();
  let lineNumber = 0;
  let model = fallbackModel;
  let speed = "standard";
  let counters;
  const compressedCodex = provider === "codex" && file.endsWith(".jsonl.zst");
  let parentId;
  for await (const line of usageLines(file)) {
    lineNumber++;
    // Most lines are prompts or tool output with no accounting fields.
    if (
      provider === "codex"
        ? !/"(?:session_meta|token_count|turn_context|thread_settings_applied)"/.test(line)
        : !/"usage"\s*:/.test(line)
    )
      continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    const at =
      typeof entry.timestamp === "number"
        ? new Date(entry.timestamp).getTime()
        : Date.parse(entry.timestamp);
    if (provider === "codex") {
      const payload = entry.payload;
      if (compressedCodex && entry.type === "session_meta" && !parentId) {
        parentId =
          payload?.forked_from_id ||
          payload?.parent_thread_id ||
          payload?.source?.subagent?.thread_spawn?.parent_thread_id;
      }
      if (entry.type === "turn_context" || payload?.type === "thread_settings_applied") {
        model = payload?.model || payload?.thread_settings?.model || model;
        speed = codexEventSpeed(entry);
      }
      const info = payload?.type === "token_count" ? payload.info : null;
      const total = info?.total_token_usage;
      if (!total) continue;
      // The first snapshot of a resumed or forked rollout carries the cumulative
      // counters of the thread it continues, so only its explicit last call is
      // this file's own. A fresh rollout's opening total equals its last call,
      // which makes the rule a no-op there.
      const opening = !counters;
      let delta = codexTokenDelta(total, counters);
      const repeated =
        counters &&
        Object.keys(delta.current).every((field) => delta.current[field] === counters[field]);
      counters = delta.current;
      if (repeated) continue;
      // Archived Codex forks can interleave cumulative counters from two runs.
      // An explicit last_token_usage, including all zeros, covers this call alone.
      const last = info.last_token_usage;
      if (
        (compressedCodex || opening) &&
        Number.isFinite(last?.input_tokens) &&
        Number.isFinite(last?.output_tokens)
      ) {
        delta = codexTokenDelta(last);
      }
      if (!Number.isFinite(at) || !(delta.input || delta.output || delta.cached || delta.write))
        continue;
      calls.set(lineNumber, {
        ...emptyBucket(model, speed, "global", "standard"),
        at,
        context_size: delta.context,
        input: delta.input,
        output: delta.output,
        cacheRead: delta.cached,
        cacheWrite: delta.write,
        ...(compressedCodex && {
          parentId: typeof parentId === "string" ? parentId.toLowerCase() : null,
          checkpoint: [
            ...Object.values(counters),
            delta.input,
            delta.output,
            delta.cached,
            delta.write,
          ].join(":"),
        }),
      });
    } else {
      const msg = entry.message;
      if (
        entry.type !== "assistant" ||
        !msg?.usage ||
        !msg.model ||
        msg.model === "<synthetic>" ||
        isInheritedUsageEntry(entry)
      )
        continue;
      const id = msg.id || lineNumber;
      const firstAt = calls.get(id)?.at ?? at;
      if (!Number.isFinite(firstAt)) continue;
      calls.set(id, {
        ...emptyBucket(
          msg.model,
          normalizeSpeed(msg.usage),
          normalizeGeo(msg.usage),
          normalizeTier(msg.usage)
        ),
        ...extractUsageFields(msg.usage),
        at: firstAt,
      });
    }
    // Keep memory bounded when the underlying log exceeds the reader budget.
    // The session aggregate still covers this file as undated usage.
    if (calls.size > MAX_CALLS_PER_FILE) {
      calls.clear();
      break;
    }
  }
  const records = Array.from(calls.values());
  if (timedUsageCache.has(file)) {
    cachedCalls -= timedUsageCache.get(file).calls.length;
    timedUsageCache.delete(file);
  }
  while (timedUsageCache.size >= 2048 || cachedCalls + records.length > MAX_CACHED_CALLS) {
    const [oldest, entry] = timedUsageCache.entries().next().value;
    timedUsageCache.delete(oldest);
    cachedCalls -= entry.calls.length;
  }
  timedUsageCache.set(file, { fingerprint, calls: records });
  cachedCalls += records.length;
  return records;
}

/**
 * The first usage snapshot of a Codex rollout with the model and speed in
 * effect when it was written, or null when the file records none. The model
 * starts from the session's own, exactly as ingestion does. It lets the
 * one-time repair learn what a stored session's opening snapshot carried
 * without replaying the whole file.
 */
async function readCodexOpeningSnapshot(file, defaultModel) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return null;
  let model = defaultModel || "unknown";
  let speed = "standard";
  for await (const line of usageLines(file)) {
    if (!/"(?:token_count|turn_context|thread_settings_applied)"/.test(line)) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const payload = entry?.payload;
    if (entry.type === "turn_context" || payload?.type === "thread_settings_applied") {
      model = payload?.model || payload?.thread_settings?.model || model;
      speed = codexEventSpeed(entry);
    }
    if (payload?.type !== "token_count") continue;
    const info = payload.info;
    if (!info?.total_token_usage) continue;
    return { total: info.total_token_usage, last: info.last_token_usage, model, speed };
  }
  return null;
}

module.exports = {
  BUCKET_SEP,
  USAGE_RECONCILE_WINDOW,
  normalizeSpeed,
  normalizeGeo,
  normalizeTier,
  bucketKey,
  emptyBucket,
  extractUsageFields,
  accumulateBucket,
  subtractBucket,
  isInheritedUsageEntry,
  rememberUsageContribution,
  readCodexOpeningSnapshot,
  readTimedTranscriptUsage,
};
