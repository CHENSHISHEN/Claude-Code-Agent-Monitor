/**
 * @file Express router for analytics endpoints, providing aggregated statistics on token usage, tool usage, daily events/sessions, agent types, and more. It queries the database for various metrics and returns them in a structured JSON format for frontend consumption.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { Router } = require("express");
const { stmts, db, readCostQuery } = require("../db");
const { automaticHistoryScansEnabled } = require("../lib/history-scan-policy");
const { parseSources } = require("../lib/source-filter");
const { parseProviders } = require("../lib/provider-filter");
const scoped = require("../lib/scoped-stats");
const { parseTimeRange } = require("../lib/time-range");
const { gatewayUsageEnabled, gatewayUsageStatus } = require("../lib/gateway-usage");

const { calculateProviderCost } = require("./pricing");

const router = Router();

router.get("/", async (req, res, next) => {
  // Client sends tz_offset (minutes from getTimezoneOffset(), e.g. 420 for PDT)
  // Negate it to get the SQLite modifier: 420 → '-420 minutes'
  const rawOffset = parseInt(req.query.tz_offset, 10);
  const tzModifier = Number.isFinite(rawOffset) ? `${-rawOffset} minutes` : "+0 minutes";

  // Optional time window from the Analytics range selector: ISO instants or
  // bare local dates (see lib/time-range.js).
  const range = parseTimeRange(req.query);
  if (range === undefined) {
    return res.status(400).json({
      error: {
        code: "INVALID_RANGE",
        message: "from/to must be ISO instants or YYYY-MM-DD dates.",
      },
    });
  }

  // Data-scope: restrict every metric to a subset of source machines when the
  // user has chosen one; otherwise use the cached prepared statements. A time
  // range also forces the dynamic path — the cached stmts are all-time only.
  const granularity = req.query.granularity || "day";
  if (!["hour", "day", "week", "month"].includes(granularity)) {
    return res
      .status(400)
      .json({ error: { code: "INVALID_GRANULARITY", message: "Use hour, day, week, or month." } });
  }
  const sources = parseSources(req);
  const providers = parseProviders(req);
  const isScoped = !!sources || !!providers;
  const dynamic = isScoped || !!range;
  const toolUsage = dynamic
    ? scoped.toolUsageCounts(db, sources, providers, range)
    : stmts.toolUsageCounts.all();
  const dailyEvents = dynamic
    ? scoped.dailyEventCounts(db, sources, providers, tzModifier, range)
    : stmts.dailyEventCounts.all(tzModifier);
  const dailySessions = dynamic
    ? scoped.dailySessionCounts(db, sources, providers, tzModifier, range)
    : stmts.dailySessionCounts.all(tzModifier);
  const agentTypes = dynamic
    ? scoped.agentTypeDistribution(db, sources, providers, range)
    : stmts.agentTypeDistribution.all();
  const overview = dynamic
    ? scoped.statsOverview(db, sources, providers, range)
    : stmts.stats.get();
  const agentsByStatus = dynamic
    ? scoped.agentStatusCounts(db, sources, providers, range)
    : stmts.agentStatusCounts.all();
  const sessionsByStatus = dynamic
    ? scoped.sessionStatusCounts(db, sources, providers, range)
    : stmts.sessionStatusCounts.all();
  const totalSubagents = dynamic
    ? scoped.totalSubagentCount(db, sources, providers, range)
    : stmts.totalSubagentCount.get();
  const eventTypes = dynamic
    ? scoped.eventTypeCounts(db, sources, providers, range)
    : stmts.eventTypeCounts.all();
  const avgEvents = dynamic
    ? scoped.avgEventsPerSession(db, sources, providers, range)
    : stmts.avgEventsPerSession.get();

  let usage;
  try {
    usage = await readCostQuery(
      scoped.usageProjectionQuery(
        sources,
        providers,
        range,
        rawOffset,
        req.query.time_zone,
        granularity
      )
    );
  } catch (error) {
    return next(error);
  }
  const { dailyTokens: rows, rules, gptRules, cursorRules } = usage;
  const totalCost = calculateProviderCost(rows, rules, gptRules, cursorRules).total_cost;
  const daily = new Map();
  const periods = new Map();
  const bucketDate = (value) => {
    if (granularity === "hour") return value;
    if (granularity === "month") return value.slice(0, 7);
    if (granularity === "week") {
      const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      return date.toISOString().slice(0, 10);
    }
    return value.slice(0, 10);
  };
  const models = new Map();
  const dailyModels = new Map();
  const fields = ["input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens"];
  const addModel = (map, key, row, date) => {
    const item = map.get(key) || {
      ...(date ? { date } : {}),
      provider: row.provider,
      model: row.model,
      tokens: 0,
      estimated_tokens: 0,
      input_tokens: 0,
      output_tokens: 0,
      cache_read_tokens: 0,
      cache_write_tokens: 0,
    };
    item.tokens += scoped.usageTokenTotal(row);
    item.estimated_tokens += row.estimated_tokens;
    for (const field of fields) item[field] += row[field];
    map.set(key, item);
  };
  const totals = { total_input: 0, total_output: 0, total_cache_read: 0, total_cache_write: 0 };
  let estimatedTokens = 0;
  for (const row of rows) {
    const tokens = scoped.usageTokenTotal(row);
    totals.total_input += row.input_tokens;
    totals.total_output += row.output_tokens;
    totals.total_cache_read += row.cache_read_tokens;
    totals.total_cache_write += row.cache_write_tokens;
    estimatedTokens += row.estimated_tokens;
    if (tokens === 0) continue;
    const period = bucketDate(row.date);
    const point = periods.get(period) || {
      date: period,
      tokens: 0,
      estimated_tokens: 0,
      cost: 0,
      breakdown: new Map(),
    };
    point.cost += calculateProviderCost([row], rules, gptRules, cursorRules).total_cost;
    point.tokens += tokens;
    point.estimated_tokens += row.estimated_tokens;
    periods.set(period, point);
    const date = row.date.slice(0, 10);
    const day = daily.get(date) || { date, tokens: 0, estimated_tokens: 0 };
    day.tokens += tokens;
    day.estimated_tokens += row.estimated_tokens;
    daily.set(date, day);
    const key = JSON.stringify([row.provider, row.model]);
    addModel(models, key, row);
    addModel(point.breakdown, key, row);
    addModel(dailyModels, JSON.stringify([date, row.provider, row.model]), row, date);
  }

  const eventPeriods = new Map();
  for (const row of scoped.dailyEventCounts(
    db,
    sources,
    providers,
    tzModifier,
    range,
    granularity
  )) {
    const date = bucketDate(row.date);
    eventPeriods.set(date, (eventPeriods.get(date) || 0) + row.count);
  }
  res.json({
    series: {
      granularity,
      tokens: [...periods.values()]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(({ breakdown, ...point }) => ({
          ...point,
          breakdown: [...breakdown.values()].sort((a, b) => b.tokens - a.tokens),
        })),
      events: [...eventPeriods]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, count]) => ({ date, count })),
    },
    tokens: totals,
    estimated_tokens: estimatedTokens,
    tokens_by_model: [...models.values()].sort((a, b) => b.tokens - a.tokens),
    total_cost: totalCost,
    tool_usage: toolUsage,
    daily_events: dailyEvents,
    daily_tokens: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    daily_token_breakdown: [...dailyModels.values()].sort((a, b) => a.date.localeCompare(b.date)),
    daily_sessions: dailySessions,
    agent_types: agentTypes,
    event_types: eventTypes,
    avg_events_per_session: avgEvents?.avg ?? 0,
    total_subagents: totalSubagents?.count ?? 0,
    overview,
    agents_by_status: Object.fromEntries(agentsByStatus.map((r) => [r.status, r.count])),
    sessions_by_status: Object.fromEntries(sessionsByStatus.map((r) => [r.status, r.count])),
    // Which token usage in this scope comes from gateways, and how fresh that is.
    ...(gatewayUsageEnabled()
      ? { gateway_usage: gatewayUsageStatus({ db, stmts }, sources, providers) }
      : {}),
  });
});

// Orca is optional. Only server-discovered IDs enter argv, never a shell or browser input.
const execFile = require("node:util").promisify(require("node:child_process").execFile);
const { localGatewayPorts } = require("../lib/gateway-usage");
async function localOrca(...args) {
  const { stdout } = await execFile("orca", [...args, "--json", "--environment", "local"], {
    timeout: 8000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  const { result, error } = JSON.parse(stdout);
  if (!result || error) throw new Error("Orca unavailable");
  return result;
}

const validId = (id) => typeof id === "string" && /^[a-zA-Z0-9][\w.-]{0,127}$/.test(id);
const agentName = (agent) => (agent === "antigravity" ? "agy" : agent);
const label = (value) => (typeof value === "string" ? value.slice(0, 200) : "");

// A coordinator can mention the same dispatch. Require the assignee's structured ID
// and exactly one provider/session pair, never a title, folder or timestamp.
function orcaMatch(page, query, assignee) {
  if (page.page?.hasMore || page.truncated?.candidates || page.truncated?.query) return null;
  const matches = new Map();
  for (const h of page.hits) {
    if (!validId(h.sessionId) || !validId(h.agent) || h.structuredSession?.sessionId !== assignee)
      continue;
    const words = h.evidence?.snippet?.split(/[^\w.-]+/) || [];
    if (!words.includes(query)) continue;
    const provider = agentName(h.agent);
    matches.set(provider + ":" + h.sessionId, { provider, sessionId: h.sessionId });
  }
  return matches.size === 1 ? matches.values().next().value : null;
}

async function pages(read, key) {
  const rows = [];
  let cursor;
  do {
    const page = await read(...(cursor == null ? [] : ["--cursor", String(cursor)]));
    rows.push(...page[key]);
    cursor = page.nextCursor;
    if (cursor == null || cursor === "") return rows;
    if (String(cursor).startsWith("-") || rows.length >= 2000 || !page[key].length)
      throw new Error("Incomplete Orca page");
  } while (true);
}

// Share one bounded background scan across clients. Publish the inventory before
// resolving links, so the first visit does not wait on every historical lookup.
function createOrcaReader(read) {
  let snapshot = null,
    loading = false,
    stale = false,
    nextRead = 0;
  const cache = new Map();
  async function update() {
    const agents = await read("agent", "list");
    const byId = new Map();
    for (const a of agents.agents) {
      if ((a.hostId && a.hostId !== "local") || !validId(a.orcaSessionId) || !validId(a.agent))
        continue;
      byId.set(a.orcaSessionId, {
        id: a.orcaSessionId,
        provider: agentName(a.agent),
        kind: a.kind,
        title: label(a.title),
        status: a.state,
      });
    }
    const sessions = [...byId.values()];
    const list = (...args) => read("orchestration", ...args);
    const runs = await pages((...c) => list("run-list", "--limit", "100", ...c), "runs");
    const tasks = [];
    for (const run of runs) {
      if (!validId(run.id)) continue;
      const result = await list("task-list", "--run", run.id);
      if (!result.tasks.length) continue;
      const workers = await pages(
        (...c) => list("worker-list", "--run", run.id, "--full", "--limit", "100", ...c),
        "workers"
      );
      for (const task of result.tasks) {
        if (!validId(task.id)) continue;
        const attempts = workers
          .filter(
            (w) =>
              w.runId === run.id &&
              w.taskId === task.id &&
              w.projection?.host?.kind === "local" &&
              validId(w.dispatchId)
          )
          .map((w) => ({ id: w.dispatchId, status: w.dispatchStatus, worker: w.workerState }));
        tasks.push({
          id: task.id,
          runId: run.id,
          title: label(task.title),
          status: task.status,
          attempts,
        });
      }
    }
    const current = {
      sessions,
      tasks,
      updatedAt: new Date().toISOString(),
      partial: !!agents.truncated,
    };
    if (!automaticHistoryScansEnabled()) {
      snapshot = current;
      stale = false;
      return;
    }
    const jobs = [];
    const used = new Set();
    function schedule(key, target, resolve) {
      used.add(key);
      const hit = cache.get(key);
      if (hit && hit.status === target.status && hit.until > Date.now()) {
        Object.assign(target, hit.value);
        return;
      }
      jobs.push(async () => {
        try {
          const value = await resolve();
          if (!value) return;
          Object.assign(target, value);
          cache.set(key, {
            value,
            status: target.status,
            until: Date.now() + (value.sessionId && target.worker ? 3600000 : 120000),
          });
        } catch {
          current.partial = true;
        }
      });
    }
    for (const task of tasks) {
      const attempt = task.attempts[0];
      if (!attempt) continue;
      const prefix = task.runId + ":" + task.id + ":";
      for (const previous of task.attempts.slice(1)) {
        const key = prefix + previous.id;
        used.add(key);
        const old = cache.get(key);
        if (old) Object.assign(previous, old.value);
      }
      schedule(prefix + attempt.id, attempt, async () => {
        const { dispatch: d } = await list("dispatch-show", "--task", task.id);
        if (!d || d.id !== attempt.id || d.task_id !== task.id || d.run_id !== task.runId)
          return null;
        const timing = { start: d.dispatched_at, end: d.completed_at };
        const owner = d.assignee_orca_session_id;
        if (!validId(owner)) return timing;
        const match = orcaMatch(await read("search", d.id, "--limit", "100"), d.id, owner);
        return { ...timing, orcaId: owner, ...match };
      });
    }
    for (const s of sessions) {
      if (s.kind !== "chat") continue;
      schedule("chat:" + s.id, s, async () => {
        const match = orcaMatch(await read("search", s.id, "--limit", "100"), s.id, s.id);
        return match?.provider === s.provider ? match : {};
      });
    }
    for (const k of cache.keys()) if (!used.has(k)) cache.delete(k);
    snapshot = current;
    stale = false;
    async function drain() {
      while (jobs.length) await jobs.shift()();
    }
    await Promise.all([drain(), drain()]);
  }
  const readSnapshot = () => {
    if (!loading && Date.now() >= nextRead) {
      loading = true;
      update()
        .catch(() => {
          stale = true;
        })
        .finally(() => {
          nextRead = Date.now() + 120000;
          loading = false;
        });
    }
    return { ...snapshot, loading, stale };
  };
  readSnapshot.peek = () =>
    !stale && snapshot && Date.now() - Date.parse(snapshot.updatedAt) < 120000 ? snapshot : null;
  return readSnapshot;
}

function orcaView(database, snapshot, providers) {
  const visible = (row) => !providers || providers.includes(row.provider);
  const sessions = (snapshot.sessions || []).filter(visible);
  const tasks = (snapshot.tasks || [])
    .map((t) => ({ ...t, attempts: t.attempts.filter(visible) }))
    .filter((t) => !providers || t.attempts.length);
  const attempts = tasks.flatMap((t) => t.attempts);
  const linked = [...attempts, ...sessions].filter((a) => a.sessionId);
  const usage = [];
  if (linked.length) {
    const ids = JSON.stringify([...new Set(linked.map((a) => a.sessionId))]);
    const ports = JSON.stringify(gatewayUsageEnabled() ? localGatewayPorts() : []);
    const rows = database
      .prepare(
        `SELECT s.id, s.provider, s.name,
      (SELECT COUNT(*) FROM events e WHERE e.session_id=s.id) AS events,
      COUNT(g.at) AS requests, SUM(g.cost) AS cost,
      SUM(g.input_tokens+g.output_tokens+g.cache_read_tokens+g.cache_write_tokens) AS tokens
      FROM sessions s LEFT JOIN gateway_usage g
        ON g.source='local' AND g.session_id=s.id AND g.agent=s.provider
        AND g.port IN (SELECT value FROM json_each(?)) AND (g.native_session_id IS NULL OR g.native_session_id=g.session_id)
      WHERE s.source='local' AND s.id IN (SELECT value FROM json_each(?))
      GROUP BY s.id`
      )
      .all(ports, ids);
    for (const row of rows) {
      const same = (a) => a.sessionId === row.id && a.provider === row.provider;
      if (linked.some(same)) usage.push({ ...row, attempts: attempts.filter(same).length });
    }
  }
  return { ...snapshot, sessions, tasks, usage };
}

// All accounting is on the recorded gateway ledger. A missing identity never
// falls back to directory similarity, and transcript estimates are not added.
function deskScope(req) {
  const sources = parseSources(req),
    providers = parseProviders(req);
  return {
    sources,
    providers,
    allows: (row) =>
      (!sources || sources.includes(row.source)) &&
      (!providers || providers.includes(row.provider)),
  };
}
function deskSignals(rows, now) {
  const bySession = new Map(),
    writers = new Map();
  for (const row of rows) {
    const list = bySession.get(row.session_id) || [];
    list.push(row);
    bySession.set(row.session_id, list);
    if (
      typeof row.file === "string" &&
      row.file &&
      !row.failed &&
      row.source === "local" &&
      !row.awaiting_input_since &&
      Date.parse(row.created_at) >= now - 300000
    ) {
      const path = require("node:path");
      if (!row.cwd || !path.isAbsolute(row.cwd)) continue;
      const file = path.resolve(row.cwd, row.file);
      if (!writers.has(file)) writers.set(file, new Set());
      writers.get(file).add(row.session_id);
    }
  }
  const alerts = [];
  const add = (s, kind, events) =>
    alerts.push({
      sessionId: s,
      kind,
      events: events
        .slice(0, 5)
        .map((e) => ({ id: e.id, at: e.created_at, type: e.event_type, tool: e.tool_name })),
    });
  for (const [id, events] of bySession) {
    const latest = events[0];
    if (latest.source !== "local" || latest.awaiting_input_since) continue;
    if (
      latest.working &&
      latest.event_type === "PreToolUse" &&
      Date.parse(latest.created_at) <= now - 900000
    )
      add(id, "stall", [latest]);
    const errors = new Map(),
      recovered = new Set();
    for (const e of events) {
      if (Date.parse(e.created_at) < now - 600000) break;
      const tool = e.tool_name || e.event_type;
      if (e.event_type === "PostToolUse" && !e.failed) recovered.add(tool);
      if (recovered.has(tool) || !e.failed) continue;
      if (!errors.has(tool)) errors.set(tool, []);
      errors.get(tool).push(e);
    }
    for (const group of errors.values()) if (group.length >= 3) add(id, "repeat", group);
  }
  for (const ids of writers.values())
    if (ids.size > 1) {
      for (const id of ids) {
        const evidence = bySession
          .get(id)
          .filter(
            (e) =>
              typeof e.file === "string" &&
              !e.failed &&
              e.cwd &&
              Date.parse(e.created_at) >= now - 300000 &&
              writers.get(require("node:path").resolve(e.cwd, e.file)) === ids
          );
        if (evidence.length) add(id, "conflict", evidence);
      }
    }
  return alerts;
}

function deskSnapshot(req, from, to, now) {
  const { sources, providers, allows } = deskScope(req);
  const scope = { sources: JSON.stringify(sources), providers: JSON.stringify(providers) };
  const scopeSQL = (alias, provider = "provider") => `
   (@sources='null' OR ${alias}.source IN (SELECT value FROM json_each(@sources)))
   AND (@providers='null' OR ${alias}.${provider} IN (SELECT value FROM json_each(@providers)))`;
  const projects = db
    .prepare("SELECT * FROM desk_projects ORDER BY length(root) DESC")
    .all()
    .filter((p) => !sources || sources.includes(p.source));
  const costs = gatewayUsageEnabled()
    ? db
        .prepare(
          `
   SELECT g.source,g.agent AS provider,g.model,g.port,s.id AS sessionId,
    COUNT(*) requests, SUM(g.cost) cost, SUM(g.input_tokens+g.output_tokens+g.cache_read_tokens+g.cache_write_tokens) tokens,
    SUM(g.cost=0) zeroCost, MAX(g.at) last
   FROM gateway_usage g LEFT JOIN sessions s ON g.session_id=s.id AND g.source=s.source AND g.agent=s.provider AND (g.native_session_id IS NULL OR g.native_session_id=g.session_id)
   WHERE g.port>0 AND g.at>=@from AND g.at<@to AND ${scopeSQL("g", "agent")}
     AND (g.source!='local' OR g.port IN (SELECT value FROM json_each(@ports)))
   GROUP BY g.source,g.agent,g.port,g.model,s.id`
        )
        .all({ ...scope, from, to, ports: JSON.stringify(localGatewayPorts()) })
    : [];
  const reviews = db
    .prepare(
      `SELECT r.* FROM desk_reviews r JOIN sessions s ON s.id=r.session_id
   WHERE ${scopeSQL("s")} ORDER BY submitted DESC,version DESC`
    )
    .all(scope);
  const include = [
    ...new Set(
      [
        validId(req.query.session) ? req.query.session : null,
        ...costs.map((c) => c.sessionId),
        ...reviews.map((r) => r.session_id),
      ].filter(Boolean)
    ),
  ];
  const sessions = db
    .prepare(
      `SELECT s.id,s.source,s.provider,s.name,s.cwd,s.model,s.status,s.started_at,s.ended_at,
    s.awaiting_input_since,s.awaiting_reason,
    COALESCE((SELECT MAX(created_at) FROM events WHERE session_id=s.id),s.ended_at,s.started_at) last_activity,
    (SELECT id FROM events WHERE session_id=s.id ORDER BY created_at DESC,id DESC LIMIT 1) eventId,
    (SELECT count(*) FROM agents WHERE session_id=s.id AND type='subagent') children
   FROM sessions s WHERE ${scopeSQL("s")} AND s.id NOT LIKE 'codex-process:%' AND
   (s.status='active' OR s.id IN (SELECT value FROM json_each(@include)) OR
    (s.started_at < @end AND COALESCE(s.ended_at,s.updated_at,s.started_at)>=@start))
   ORDER BY last_activity DESC`
    )
    .all({
      ...scope,
      include: JSON.stringify(include),
      start: new Date(from).toISOString(),
      end: new Date(to).toISOString(),
    });
  for (const s of sessions) {
    s.root =
      projects.find(
        (p) =>
          p.source === s.source &&
          (s.cwd === p.root || s.cwd?.startsWith(p.root + "/") || s.cwd?.startsWith(p.root + "\\"))
      )?.root || s.cwd;
  }
  const recent = db
    .prepare(
      `SELECT e.id,e.session_id,e.event_type,e.tool_name,e.created_at,s.source,s.cwd,s.awaiting_input_since,
   EXISTS(SELECT 1 FROM agents a WHERE a.session_id=s.id AND a.status='working') working,
   CASE WHEN e.event_type IN ('ToolError','PostToolUseFailure','APIError') THEN 1
    WHEN e.event_type='PostToolUse' AND json_valid(e.data) THEN json_extract(e.data,'$.tool_response.is_error') ELSE 0 END failed,
   CASE WHEN e.event_type='PostToolUse' AND e.tool_name IN ('Edit','Write','MultiEdit') AND json_valid(e.data)
    THEN json_extract(e.data,'$.tool_input.file_path') END file
   FROM events e JOIN sessions s ON e.session_id=s.id
   WHERE s.status='active' AND s.source='local' AND ${scopeSQL("s")} AND e.created_at>=@since
   ORDER BY e.created_at DESC,e.id DESC`
    )
    .all({ ...scope, since: new Date(now - 3600000).toISOString() });
  const triage = db
    .prepare("SELECT * FROM desk_triage WHERE changed>=?")
    .all(now - 30 * 86400000)
    .filter(allows);
  const gateways = db
    .prepare("SELECT source,port,status,last_sync_at FROM gateway_sync_state")
    .all()
    .filter((g) => !sources || sources.includes(g.source));
  const origins = db
    .prepare("SELECT id,status,last_sync_at FROM remote_sources")
    .all()
    .filter((r) => !sources || sources.includes(r.id));
  return {
    from,
    to,
    projects: projects.filter((p) =>
      sessions.some((s) => s.source === p.source && s.root === p.root)
    ),
    sessions,
    costs,
    reviews,
    triage,
    alerts: deskSignals(recent, now),
    gateways,
    origins,
  };
}

router.get("/desk", (req, res) => {
  const from = Number(req.query.from),
    to = Number(req.query.to);
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 0 ||
    to <= from ||
    to - from > 32 * 86400000 ||
    to > Date.now() + 86400000
  )
    return res.status(400).json({ error: "range" });
  res.set("Cache-Control", "no-store").json(deskSnapshot(req, from, to, Date.now()));
});

// Desk actions annotate the dashboard only. No submitted text is executed or
// fetched. A decision can settle only the latest pending immutable revision.
const validNote = (v, n) =>
  typeof v === "string" && !!v.trim() && v.length <= n && !/[\x00-\x08\x0b-\x1f]/.test(v);
function saveDesk(req) {
  const b = req.body || {},
    now = Date.now();
  const session =
    typeof b.id === "string" &&
    db.prepare("SELECT id,cwd,source,provider FROM sessions WHERE id=?").get(b.id);
  if (!session || !deskScope(req).allows(session)) return 404;
  const { id, source, provider, cwd } = session;
  if (b.action === "triage") {
    if (!validNote(b.item, 500) || !["read", "handled", "later", "open"].includes(b.state))
      return 400;
    db.prepare("DELETE FROM desk_triage WHERE changed<?").run(now - 30 * 86400000);
    db.prepare("INSERT OR REPLACE INTO desk_triage VALUES(?,?,?,?,?)").run(
      source,
      provider,
      b.item,
      b.state,
      now
    );
    return 200;
  }
  if (b.action === "project") {
    const root = b.root;
    if (
      !cwd ||
      !validNote(root, 1024) ||
      root.length < 2 ||
      /(^|[\\/])\.\.?([\\/]|$)|[\\/]$/.test(root) ||
      !(cwd === root || cwd.startsWith(root + "/") || cwd.startsWith(root + "\\"))
    )
      return 400;
    if (b.clear === true) {
      db.prepare("DELETE FROM desk_projects WHERE source=? AND root=?").run(source, root);
      return 200;
    }
    if (b.budget !== null && (!Number.isFinite(b.budget) || b.budget <= 0 || b.budget > 1e9))
      return 400;
    if (
      b.charter !== "" &&
      (!validNote(b.charter, 300) ||
        !/(^|\/)(AGENTS|CLAUDE|GEMINI)\.md(#[^\s]+)?$/.test(b.charter) ||
        b.charter.includes("..") ||
        b.charter.includes(":"))
    )
      return 400;
    db.prepare("INSERT OR REPLACE INTO desk_projects VALUES(?,?,?,?)").run(
      source,
      root,
      b.budget,
      b.charter
    );
    return 200;
  }
  const task = b.task || "";
  if (typeof task !== "string" || (task && !validId(task))) return 400;
  const last = db
    .prepare(
      "SELECT * FROM desk_reviews WHERE session_id=? AND task=? ORDER BY version DESC LIMIT 1"
    )
    .get(id, task);
  if ((last?.version || 0) !== b.version) return 409;
  if (b.action === "submit") {
    if (last?.decision === "pending") return 409;
    if (
      task &&
      (source !== "local" ||
        !readOrca().tasks?.some(
          (t) =>
            t.id === task && t.attempts.some((a) => a.sessionId === id && a.provider === provider)
        ))
    )
      return 400;
    if (
      !validNote(b.summary, 500) ||
      !validNote(b.evidence, 300) ||
      !validNote(b.revision, 128) ||
      !/^(?:[a-f0-9]{7,64}|(?:PR|MR)#\d+|diff:[\w./-]+)$/i.test(b.revision)
    )
      return 400;
    db.prepare(
      "INSERT INTO desk_reviews(session_id,task,version,summary,evidence,revision,submitted) VALUES(?,?,?,?,?,?,?)"
    ).run(id, task, b.version + 1, b.summary.trim(), b.evidence.trim(), b.revision, now);
    return 200;
  }
  if (!["accept", "return"].includes(b.action)) return 400;
  if (last?.decision !== "pending") return 409;
  if (
    b.action === "accept" &&
    (b.confirm !== true || !last.evidence || !last.revision || now - last.submitted > 7 * 86400000)
  )
    return 400;
  if (b.action === "return" && !validNote(b.reason, 300)) return 400;
  db.prepare(
    "UPDATE desk_reviews SET decision=?,reason=?,decided=? WHERE session_id=? AND task=? AND version=?"
  ).run(b.action, b.action === "return" ? b.reason.trim() : null, now, id, task, b.version);
  return 200;
}
router.post("/desk", (req, res) => {
  if (!req.is("application/json")) return res.status(415).json({ error: "json" });
  const code = db.transaction(saveDesk).immediate(req);
  res
    .status(code)
    .json(code === 200 ? { ok: true } : { error: code === 409 ? "changed" : "invalid" });
});

// Only exact, mutually corroborated local Claude tool calls can allocate a
// response. Never spread the remainder by time, task count or text similarity.
async function verifiedResponses(session, attempts, readLines) {
  const calls = db
    .prepare(
      `SELECT json_extract(data,'$.prompt_id') prompt,
 json_extract(data,'$.tool_use_id') tool,json_extract(data,'$.tool_input.command') command
 FROM events WHERE session_id=? AND event_type='PostToolUse' AND json_valid(data)
 AND json_type(data,'$.prompt_id')='text' AND json_type(data,'$.tool_use_id')='text'`
    )
    .all(session);
  const owners = new Map();
  for (const c of calls) {
    if (
      typeof c.command !== "string" ||
      !c.prompt ||
      !/(?:^|\/)orca\s+orchestration\s+send\s/.test(c.command.trim()) ||
      !/(?:^|\s)--type\s+worker_done(?:\s|$)/.test(c.command)
    )
      continue;
    const ids = c.command.match(/--dispatch-id\s+[\w.-]+/g) || [];
    const match = attempts.find(
      (a) =>
        ids.length === 1 &&
        ids[0].split(/\s+/)[1] === a.id &&
        c.command.match(/(?:^|\s)--task-id\s+([\w.-]+)/)?.[1] === a.task
    );
    if (!owners.has(c.prompt)) owners.set(c.prompt, new Set());
    owners.get(c.prompt).add(match?.id || null);
  }
  if (!owners.size) return new Map();
  const tools = new Map();
  for (const c of calls) {
    const ids = owners.get(c.prompt);
    const owner = ids?.size === 1 ? [...ids][0] : null;
    tools.set(c.tool, tools.has(c.tool) && tools.get(c.tool) !== owner ? null : owner);
  }
  const out = new Map();
  const { isInheritedUsageEntry } = require("../lib/token-usage");
  for await (const line of readLines()) {
    if (!line.includes("tool_use")) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const m = entry?.message;
    if (
      entry?.sessionId !== session ||
      entry.type !== "assistant" ||
      !m?.id ||
      !Array.isArray(m.content) ||
      isInheritedUsageEntry(entry)
    )
      continue;
    for (const item of m.content) {
      if (item?.type !== "tool_use" || !item.id) continue;
      const owner = tools.get(item.id) || null;
      out.set(m.id, out.has(m.id) && out.get(m.id) !== owner ? null : owner);
    }
  }
  return out;
}
async function attachTaskCosts(view) {
  if (
    !automaticHistoryScansEnabled() ||
    view.loading ||
    view.stale ||
    view.partial ||
    !gatewayUsageEnabled()
  )
    return;
  const { getTranscriptPath, getSnapshotTranscriptPath } = require("../lib/claude-home");
  const { pickMoreComplete, createTranscriptLineReader } = require("../lib/snapshot-store");
  const requests = db.prepare(`SELECT response_id, cost FROM gateway_usage WHERE source='local'
  AND agent='claude' AND session_id=? AND response_id IS NOT NULL AND response_id!=''
  AND port IN (SELECT value FROM json_each(?))
  GROUP BY response_id HAVING count(*)=1 AND (native_session_id IS NULL OR native_session_id=session_id)`);
  for (const u of view.usage) {
    if (u.provider !== "claude" || !u.attempts || !validId(u.id)) continue;
    const rows = requests.all(u.id, JSON.stringify(localGatewayPorts()));
    if (!rows.length) continue;
    const attempts = view.tasks.flatMap((t) =>
      t.attempts
        .filter((a) => a.sessionId === u.id && a.provider === u.provider)
        .map((a) => ({ task: t.id, id: a.id }))
    );
    try {
      const links = await verifiedResponses(u.id, attempts, () => {
        const cwd = db
          .prepare("SELECT cwd FROM sessions WHERE id=? AND source='local'")
          .get(u.id)?.cwd;
        const file = pickMoreComplete(
          getTranscriptPath(u.id, cwd),
          getSnapshotTranscriptPath(u.id)
        );
        return file ? createTranscriptLineReader(file) : [];
      });
      for (const row of rows) {
        const id = links.get(row.response_id);
        if (!id) continue;
        const cost = (u.verified ??= []);
        let part = cost.find((c) => c.id === id);
        if (!part) {
          part = { id, cost: 0, requests: 0 };
          cost.push(part);
        }
        part.cost += row.cost;
        part.requests++;
      }
    } catch {
      view.partial = true;
    }
  }
}

const readOrca = createOrcaReader(localOrca);
router.get("/orca", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const sources = parseSources(req);
  if (sources && !sources.includes("local"))
    return res.json({ excluded: true, sessions: [], tasks: [], usage: [] });
  const view = orcaView(db, readOrca(), parseProviders(req));
  await attachTaskCosts(view);
  res.json(view);
});

router.createOrcaReader = createOrcaReader;
router.orcaView = orcaView;
router.peekOrca = readOrca.peek;
router.attachTaskCosts = attachTaskCosts;

module.exports = router;
