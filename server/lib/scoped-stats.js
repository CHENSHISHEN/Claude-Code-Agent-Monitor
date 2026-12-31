/**
 * @file scoped-stats.js
 * @description Provider- and source-scoped variants of the dashboard aggregate
 * queries. They keep all statistics aligned with the global data selectors
 * without changing the fast prepared-statement path when no scope is active.
 * Every helper also accepts an optional time window (`range`, precomputed UTC
 * instants) so the Analytics page can narrow its metrics to today / 24h / 7d /
 * 30d / a custom span. Sessions window on `started_at`; event-driven metrics
 * window on `events.created_at` so a long-running session's fresh activity
 * still lands in a "today" view. Token usage of a (source, provider) pair that
 * a magpie gateway meters is read from the gateway's rows (lib/gateway-usage.js)
 * instead of from transcripts.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { automaticHistoryScansEnabled } = require("./history-scan-policy");
const fs = require("node:fs");
const path = require("node:path");
const {
  getProjectsDir,
  getSnapshotTranscriptPath,
  getTranscriptSnapshotDir,
} = require("./claude-home");
const { getCodexHome, findCompressedCodexRollouts } = require("./codex-home");
const { pickMoreComplete } = require("./snapshot-store");
const { readTimedTranscriptUsage } = require("./token-usage");
const { gatewayCoverage, gatewayUsageEnabled, gatewayUsageRows } = require("./gateway-usage");

function placeholders(values) {
  return values.map(() => "?").join(",");
}

/**
 * Optional time window shared by every helper: `{ from, to }` are UTC ISO
 * instants (either may be null for an open bound). Date-only values are not
 * accepted — callers convert local dates to instants so day boundaries match
 * the viewer's timezone.
 * @typedef {{from?: string|null, to?: string|null}} StatsRange
 */

function sessionScope(sources, providers, alias = "", range = null) {
  const prefix = alias ? `${alias}.` : "";
  const clauses = [];
  const params = [];
  if (sources?.length) {
    clauses.push(`${prefix}source IN (${placeholders(sources)})`);
    params.push(...sources);
  }
  if (providers?.length) {
    clauses.push(`${prefix}provider IN (${placeholders(providers)})`);
    params.push(...providers);
  }
  if (range?.from) {
    clauses.push(`${prefix}started_at >= ?`);
    params.push(range.from);
  }
  if (range?.to) {
    clauses.push(`${prefix}started_at < ?`);
    params.push(range.to);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

function sessionSubquery(sources, providers, range = null) {
  const scope = sessionScope(sources, providers, "", range);
  return { sql: `SELECT id FROM sessions ${scope.where}`, params: scope.params };
}

/** WHERE fragment bounding an event column (`created_at`) to the range. */
function eventRangeClause(range) {
  if (!range?.from && !range?.to) return { where: "", params: [] };
  const clauses = [];
  const params = [];
  if (range.from) {
    clauses.push("created_at >= ?");
    params.push(range.from);
  }
  if (range.to) {
    clauses.push("created_at < ?");
    params.push(range.to);
  }
  return { where: clauses.join(" AND "), params };
}

const GLOBAL_STATS_SQL = `SELECT
  (SELECT COUNT(*) FROM sessions) as total_sessions,
  (SELECT COUNT(*) FROM sessions WHERE status = 'active') as active_sessions,
  (SELECT COUNT(*) FROM agents WHERE status IN ('working', 'waiting')) as active_agents,
  (SELECT COUNT(*) FROM agents) as total_agents,
  (SELECT COUNT(*) FROM events) as total_events`;

function globalStatsSql(db) {
  return require("./global-event-count").trustedGlobalEventCount(db) === null
    ? GLOBAL_STATS_SQL
    : GLOBAL_STATS_SQL.replace(
        "(SELECT COUNT(*) FROM events)",
        "(SELECT total FROM monitor_event_count WHERE singleton = 1)"
      );
}

function statsOverview(db, sources, providers, range = null) {
  const scope = sessionScope(sources, providers, "", range);
  const sessions = `SELECT id FROM sessions ${scope.where}`;
  const active = sessionScope(sources, providers, "", range);
  const activeWhere = active.where
    ? `${active.where} AND status = 'active'`
    : "WHERE status = 'active'";
  const eventCount =
    require("./global-event-count").trustedGlobalEventCount(db) !== null
      ? `SELECT COALESCE(SUM(total),0) FROM monitor_session_event_counts WHERE session_id IN (${sessions})`
      : `SELECT COUNT(*) FROM events WHERE session_id IN (${sessions})`;
  return db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM sessions ${scope.where}) as total_sessions,
        (SELECT COUNT(*) FROM sessions ${activeWhere}) as active_sessions,
        (SELECT COUNT(*) FROM agents WHERE status IN ('working','waiting') AND session_id IN (${sessions})) as active_agents,
        (SELECT COUNT(*) FROM agents WHERE session_id IN (${sessions})) as total_agents,
        (${eventCount}) as total_events`
    )
    .get(...scope.params, ...active.params, ...scope.params, ...scope.params, ...scope.params);
}

function agentStatusCounts(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers, range);
  return db
    .prepare(
      `SELECT status, COUNT(*) as count FROM agents WHERE session_id IN (${scope.sql}) GROUP BY status`
    )
    .all(...scope.params);
}

function sessionStatusCounts(db, sources, providers, range = null) {
  const scope = sessionScope(sources, providers, "", range);
  return db
    .prepare(`SELECT status, COUNT(*) as count FROM sessions ${scope.where} GROUP BY status`)
    .all(...scope.params);
}

function countEventsToday(db, sources, providers, todayStart) {
  const scope = sessionSubquery(sources, providers);
  return db
    .prepare(
      `SELECT COUNT(*) as count FROM events
       WHERE created_at >= ?
         AND session_id IN (${scope.sql})`
    )
    .get(todayStart, ...scope.params);
}

function tokenTotals(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers, range);
  return db
    .prepare(
      `SELECT
        COALESCE(SUM(input_tokens + baseline_input), 0) as total_input,
        COALESCE(SUM(output_tokens + baseline_output), 0) as total_output,
        COALESCE(SUM(cache_read_tokens + baseline_cache_read), 0) as total_cache_read,
        COALESCE(SUM(cache_write_tokens + baseline_cache_write), 0) as total_cache_write,
        COALESCE(SUM(cache_write_1h_tokens + baseline_cache_write_1h), 0) as total_cache_write_1h,
        COALESCE(SUM(web_search_requests + baseline_web_search), 0) as total_web_search,
        COALESCE(SUM(web_fetch_requests + baseline_web_fetch), 0) as total_web_fetch,
        COALESCE(SUM(code_execution_requests + baseline_code_execution), 0) as total_code_execution
       FROM token_usage WHERE session_id IN (${scope.sql})`
    )
    .get(...scope.params);
}

function toolUsageCounts(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers);
  const window = eventRangeClause(range);
  const where = ["tool_name IS NOT NULL", window.where].filter(Boolean).join(" AND ");
  return db
    .prepare(
      `SELECT tool_name, COUNT(*) as count FROM events
       WHERE ${where} AND session_id IN (${scope.sql})
       GROUP BY tool_name ORDER BY count DESC LIMIT 20`
    )
    .all(...window.params, ...scope.params);
}

function dailyEventCounts(db, sources, providers, tzModifier, range = null, granularity = "day") {
  const scope = sessionSubquery(sources, providers);
  const window = eventRangeClause(range);
  const where = ["created_at >= DATE('now', '-365 days')", window.where]
    .filter(Boolean)
    .join(" AND ");
  return db
    .prepare(
      `SELECT strftime(?, created_at, ?) as date, COUNT(*) as count FROM events
       WHERE ${where} AND session_id IN (${scope.sql})
       GROUP BY 1 ORDER BY date ASC`
    )
    .all(
      granularity === "hour" ? "%Y-%m-%dT%H:00" : "%Y-%m-%d",
      tzModifier,
      ...window.params,
      ...scope.params
    );
}

function dailySessionCounts(db, sources, providers, tzModifier, range = null) {
  const scope = sessionScope(sources, providers, "", range);
  const clauses = ["started_at >= DATE('now', '-365 days')", scope.where.replace(/^WHERE /, "")]
    .filter(Boolean)
    .join(" AND ");
  return db
    .prepare(
      `SELECT DATE(started_at, ?) as date, COUNT(*) as count FROM sessions
       WHERE ${clauses} GROUP BY 1 ORDER BY date ASC`
    )
    .all(tzModifier, ...scope.params);
}

function agentTypeDistribution(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers, range);
  return db
    .prepare(
      `SELECT subagent_type, COUNT(*) as count FROM agents
       WHERE type = 'subagent' AND subagent_type IS NOT NULL AND session_id IN (${scope.sql})
       GROUP BY subagent_type ORDER BY count DESC`
    )
    .all(...scope.params);
}

function totalSubagentCount(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers, range);
  return db
    .prepare(
      `SELECT COUNT(*) as count FROM agents WHERE type = 'subagent' AND session_id IN (${scope.sql})`
    )
    .get(...scope.params);
}

function eventTypeCounts(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers);
  const window = eventRangeClause(range);
  const where = [window.where].filter(Boolean).join(" AND ");
  const whereSql = where ? `AND ${where}` : "";
  return db
    .prepare(
      `SELECT event_type, COUNT(*) as count FROM events
       WHERE session_id IN (${scope.sql}) ${whereSql} GROUP BY event_type ORDER BY count DESC`
    )
    .all(...scope.params, ...window.params);
}

function avgEventsPerSession(db, sources, providers, range = null) {
  const scope = sessionSubquery(sources, providers);
  const window = eventRangeClause(range);
  const windowSql = window.where ? `AND ${window.where}` : "";
  const sessions = sessionScope(sources, providers, "", range);
  return db
    .prepare(
      `SELECT ROUND(CAST(COUNT(*) AS REAL) /
         MAX(1, (SELECT COUNT(*) FROM sessions ${sessions.where})), 1) as avg
       FROM events WHERE session_id IN (${scope.sql}) ${windowSql}`
    )
    .get(...sessions.params, ...scope.params, ...window.params);
}

const USAGE_FIELDS = {
  input_tokens: ["input", "baseline_input"],
  output_tokens: ["output", "baseline_output"],
  cache_read_tokens: ["cacheRead", "baseline_cache_read"],
  cache_write_tokens: ["cacheWrite", "baseline_cache_write"],
  cache_write_1h_tokens: ["cacheWrite1h", "baseline_cache_write_1h"],
  web_search_requests: ["webSearch", "baseline_web_search"],
  web_fetch_requests: ["webFetch", "baseline_web_fetch"],
  code_execution_requests: ["codeExec", "baseline_code_execution"],
};
const USAGE_COLUMNS = Object.keys(USAGE_FIELDS);
const tokenDimensions = (model, speed, geo, tier, context = "short") =>
  JSON.stringify([model, speed, geo, tier, context]);

function usageProjectionQuery(sources, providers, range, tzOffset, timeZone, granularity = "day") {
  const scope = sessionScope(sources, providers, "s", { to: range?.to });
  const includeLocalCodex =
    (!sources?.length || sources.includes("local")) &&
    (!providers?.length || providers.includes("codex"));
  return {
    sql: `SELECT tu.*, s.provider, s.started_at, s.ended_at, s.updated_at, s.status,
                 s.cwd, s.transcript_path, s.source, s.model AS session_model
          FROM token_usage tu JOIN sessions s ON s.id = tu.session_id ${scope.where}
          ORDER BY tu.session_id`,
    params: scope.params,
    usage: {
      range,
      tzOffset,
      timeZone,
      granularity,
      codexHome: includeLocalCodex ? getCodexHome() : null,
      // Gateway rows stand in for the transcripts of the pairs they cover.
      gateway: gatewayUsageEnabled(),
      sources,
      providers,
    },
  };
}

function flatSubagentSources(main, snapshots, sessionId) {
  const files = new Map();
  const liveDirs = main
    ? [
        path.join(path.dirname(main), sessionId, "subagents"),
        path.join(path.dirname(main), "subagents", sessionId),
      ]
    : [];
  for (const dir of [snapshots, ...liveDirs]) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.match(/\.jsonl(?:\.gz)?$/)) continue;
      const key = entry.name.replace(/\.gz$/, "");
      files.set(key, pickMoreComplete(path.join(dir, entry.name), files.get(key)));
    }
  }
  return files.values();
}

function transcriptSources(session) {
  const main = session.transcript_path;
  if (session.provider === "codex") return main ? [main] : [];
  if (session.provider !== "claude") return [];
  const id = session.session_id;
  if (!/^[\w.-]+$/.test(id) || id === "." || id === "..") return [];
  const inferred =
    session.source === "local" && session.cwd
      ? path.join(getProjectsDir(), session.cwd.replace(/[^a-zA-Z0-9]/g, "-"), `${id}.jsonl`)
      : null;
  const live = main || inferred;
  const liveFile = live && fs.existsSync(live) ? live : null;
  const best = pickMoreComplete(liveFile, getSnapshotTranscriptPath(id));
  const subagents = flatSubagentSources(
    live,
    path.join(getTranscriptSnapshotDir(), id, "subagents"),
    id
  );
  return [best, ...subagents].filter(Boolean);
}

function cursorCalls(db, sessionId) {
  return db
    .prepare(
      `SELECT tu.*, MIN(e.created_at) AS occurred_at FROM cursor_turn_usage tu
    JOIN events e ON e.session_id = tu.session_id
      AND e.event_type IN ('afterAgentResponse', 'Stop')
      AND json_extract(CASE WHEN json_valid(e.data) THEN e.data END, '$.generation_id') = tu.generation_id
    WHERE tu.session_id = ? GROUP BY tu.generation_id`
    )
    .all(sessionId)
    .map((row) => ({
      ...row,
      geo: "global",
      tier: "standard",
      at: Date.parse(row.occurred_at),
      input: row.input_tokens,
      output: row.output_tokens,
      cacheRead: row.cache_read_tokens,
      cacheWrite: row.cache_write_tokens,
    }));
}

const timedCallKey = (call) => `${call.at}:${call.input}:${call.output}:${call.cacheRead}`;

/**
 * Every call a thread recorded in the given rollouts. Codex resumes a thread
 * in a new file, so one thread spans several segments; a segment kept in both
 * history folders collapses through its file name and checkpoint.
 */
async function compressedCodexCalls(files, model, from) {
  const calls = new Map();
  for (const file of files || []) {
    try {
      if (fs.statSync(file).mtimeMs < from) continue;
      for (const call of await readTimedTranscriptUsage(file, "codex", model))
        calls.set(`${path.basename(file)}:${call.checkpoint}`, call);
    } catch {
      /* The same rollout may also be available in the other history folder. */
    }
  }
  return [...calls.values()].sort((a, b) => a.at - b.at);
}

/**
 * Allocate persisted totals to recorded calls, then attribute the remainder to
 * session start. A (source, provider) pair that a gateway meters leaves this
 * path entirely — its sessions and archives are not read — and is answered
 * from the gateway's rows, at the cost the gateway billed.
 */
async function projectTokenUsage(
  db,
  rows,
  { range, tzOffset, timeZone, granularity, codexHome, gateway, sources, providers }
) {
  const days = new Map();
  const from = range?.from ? Date.parse(range.from) : -Infinity;
  const to = range?.to ? Date.parse(range.to) : Infinity;
  const scanHistory = automaticHistoryScansEnabled();
  const covered = gateway ? gatewayCoverage(db, sources, providers) : null;
  const metered = (session) => covered.has(`${session.source}|${session.provider}`);
  const archives =
    scanHistory && codexHome && !covered?.has("local|codex")
      ? findCompressedCodexRollouts(codexHome, to)
      : new Map();
  const coveredArchives = new Set();
  const ancestorCheckpoints = new Map();

  // A fork can rewrite the timestamp of an inherited checkpoint. Compare the
  // counters only within its declared ancestry, keeping the fork's new calls.
  async function replayedCodexCheckpoints(id, calls) {
    const inherited = [];
    const visited = new Set([id.toLowerCase()]);
    let parent = calls[0]?.parentId;
    while (archives.has(parent) && !visited.has(parent)) {
      visited.add(parent);
      if (!ancestorCheckpoints.has(parent)) {
        if (ancestorCheckpoints.size === 64)
          ancestorCheckpoints.delete(ancestorCheckpoints.keys().next().value);
        ancestorCheckpoints.set(
          parent,
          compressedCodexCalls(archives.get(parent), null, -Infinity).then((rows) => ({
            parentId: rows[0]?.parentId,
            checkpoints: new Set(rows.map((row) => row.checkpoint)),
          }))
        );
      }
      const lineage = await ancestorCheckpoints.get(parent);
      inherited.push(lineage.checkpoints);
      parent = lineage.parentId;
    }
    return (call) => inherited.some((checkpoints) => checkpoints.has(call.checkpoint));
  }
  let formatter;
  try {
    if (typeof timeZone === "string")
      formatter = new Intl.DateTimeFormat("sv-SE", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        ...(granularity === "hour" ? { hour: "2-digit", hourCycle: "h23" } : {}),
      });
  } catch {
    /* Older clients use the fixed offset. */
  }
  const offsetMs =
    (Number.isFinite(tzOffset) && Math.abs(tzOffset) <= 24 * 60 ? tzOffset : 0) * 60000;
  const add = (at, bucket, counts, estimated, cost) => {
    if (
      !Number.isFinite(at) ||
      at < from ||
      at >= to ||
      !USAGE_COLUMNS.some((key) => counts[key] > 0)
    )
      return;
    const local = formatter
      ? formatter.format(at).replace(" ", "T")
      : new Date(at - offsetMs).toISOString();
    const date = granularity === "hour" ? `${local.slice(0, 13)}:00` : local.slice(0, 10);
    const { provider, model, speed, inference_geo, service_tier, context_size } = bucket;
    const key = JSON.stringify([
      date,
      provider,
      model,
      speed,
      inference_geo,
      service_tier,
      context_size,
    ]);
    let daily = days.get(key);
    if (!daily) {
      daily = {
        date,
        provider,
        model,
        speed,
        inference_geo,
        service_tier,
        context_size,
        estimated_tokens: 0,
      };
      for (const field of USAGE_COLUMNS) daily[field] = 0;
      days.set(key, daily);
    }
    for (const field of USAGE_COLUMNS) daily[field] += counts[field];
    if (estimated) daily.estimated_tokens += usageTokenTotal(counts);
    if (cost !== undefined) {
      daily.gateway = 1;
      daily.gateway_cost = (daily.gateway_cost || 0) + cost;
    }
  };

  const allocateSession = async (sessionRows) => {
    const session = sessionRows[0];
    const compressed =
      session.provider === "codex" && session.source === "local"
        ? archives.get(session.session_id.toLowerCase())
        : null;
    coveredArchives.add(session.session_id.toLowerCase());
    const buckets = new Map();
    for (const row of sessionRows) {
      const remaining = Object.fromEntries(
        USAGE_COLUMNS.map((key) => [key, row[key] + row[USAGE_FIELDS[key][1]]])
      );
      buckets.set(
        tokenDimensions(
          row.model,
          row.speed,
          row.inference_geo,
          row.service_tier,
          row.context_size
        ),
        { row, remaining }
      );
    }
    const allocate = (call, replayed = false) => {
      if (!Number.isFinite(call.at)) return;
      const bucket = buckets.get(
        tokenDimensions(call.model, call.speed, call.geo, call.tier, call.context_size)
      );
      if (!bucket) return;
      const counts = {};
      for (const key of USAGE_COLUMNS) {
        const amount = Math.min(
          bucket.remaining[key],
          Math.max(0, Number(call[USAGE_FIELDS[key][0]]) || 0)
        );
        bucket.remaining[key] -= amount;
        counts[key] = amount;
      }
      if (!replayed) add(call.at, bucket.row, counts, false);
    };
    const lastActivity = Math.max(
      Date.parse(session.started_at),
      Date.parse(session.ended_at) || 0,
      Date.parse(session.updated_at) || 0
    );
    if (session.status === "active" || !(lastActivity < from)) {
      if (session.provider === "cursor") {
        for (const call of cursorCalls(db, session.session_id)) allocate(call);
      } else if (scanHistory) {
        const liveCalls = new Set();
        for (const file of transcriptSources(session)) {
          try {
            const calls = await readTimedTranscriptUsage(
              file,
              session.provider,
              session.session_model
            );
            for (const call of calls) {
              liveCalls.add(timedCallKey(call));
              allocate(call);
            }
          } catch {
            /* A removed or unreadable transcript leaves its aggregate available. */
          }
        }
        if (compressed) {
          // The segments a resumed thread keeps as archives, less any call the
          // live transcript already provided.
          const calls = await compressedCodexCalls(compressed, session.session_model, from);
          const isReplay = await replayedCodexCheckpoints(session.session_id, calls);
          for (const call of calls)
            if (!liveCalls.has(timedCallKey(call))) allocate(call, isReplay(call));
        }
      }
    }
    for (const bucket of buckets.values())
      add(Date.parse(session.started_at), bucket.row, bucket.remaining, true);
  };

  let sessionRows = [];
  for (const row of rows) {
    if (sessionRows.length && row.session_id !== sessionRows[0].session_id) {
      if (!covered || !metered(sessionRows[0])) await allocateSession(sessionRows);
      sessionRows = [];
    }
    sessionRows.push(row);
  }
  if (sessionRows.length && (!covered || !metered(sessionRows[0]))) {
    await allocateSession(sessionRows);
  }

  if (archives.size) {
    const owner = db.prepare(`SELECT s.provider, s.source, s.model,
      EXISTS (SELECT 1 FROM token_usage tu WHERE tu.session_id = s.id) AS has_usage
      FROM sessions s WHERE s.id = ?`);
    // Read a small batch at a time so decompression can use the thread pool without
    // opening the whole archive or blocking live dashboard reads.
    const archiveEntries = [...archives];
    for (let i = 0; i < archiveEntries.length; i += 4) {
      await Promise.all(
        archiveEntries.slice(i, i + 4).map(async ([id, files]) => {
          if (coveredArchives.has(id)) return;
          const session = owner.get(id);
          if (
            session &&
            (session.has_usage || session.provider !== "codex" || session.source !== "local")
          )
            return;
          const calls = await compressedCodexCalls(files, session?.model, from);
          const isReplay = await replayedCodexCheckpoints(id, calls);
          for (const call of calls) {
            if (call.at < from || call.at >= to || isReplay(call)) continue;
            const counts = Object.fromEntries(
              USAGE_COLUMNS.map((key) => [key, call[USAGE_FIELDS[key][0]] || 0])
            );
            add(
              call.at,
              {
                provider: "codex",
                model: call.model,
                speed: call.speed,
                inference_geo: call.geo,
                service_tier: call.tier,
                context_size: call.context_size,
              },
              counts,
              false
            );
          }
        })
      );
    }
  }
  if (covered?.size) {
    // Each request the gateway metered, at its own time and cost.
    for (const row of gatewayUsageRows(db, sources, providers, from, to)) {
      add(
        row.at,
        {
          provider: row.provider,
          model: row.model,
          speed: null,
          inference_geo: null,
          service_tier: null,
          context_size: null,
        },
        {
          input_tokens: row.input_tokens,
          output_tokens: row.output_tokens,
          cache_read_tokens: row.cache_read_tokens,
          cache_write_tokens: row.cache_write_tokens,
          cache_write_1h_tokens: 0,
          web_search_requests: 0,
          web_fetch_requests: 0,
          code_execution_requests: 0,
        },
        false,
        row.cost
      );
    }
  }
  return [...days.values()];
}

function usageTokenTotal(row) {
  return row.input_tokens + row.output_tokens + row.cache_read_tokens + row.cache_write_tokens;
}

module.exports = {
  GLOBAL_STATS_SQL,
  globalStatsSql,
  statsOverview,
  agentStatusCounts,
  sessionStatusCounts,
  countEventsToday,
  tokenTotals,
  toolUsageCounts,
  dailyEventCounts,
  dailySessionCounts,
  agentTypeDistribution,
  totalSubagentCount,
  eventTypeCounts,
  avgEventsPerSession,
  usageProjectionQuery,
  projectTokenUsage,
  usageTokenTotal,
};
