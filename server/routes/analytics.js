/**
 * @file Express router for analytics endpoints, providing aggregated statistics on token usage, tool usage, daily events/sessions, agent types, and more. It queries the database for various metrics and returns them in a structured JSON format for frontend consumption.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { Router } = require("express");
const { stmts, db, readCostQuery } = require("../db");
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

module.exports = router;
