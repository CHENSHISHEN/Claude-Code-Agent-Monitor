/**
 * @file Express router for analytics endpoints, providing aggregated statistics on token usage, tool usage, daily events/sessions, agent types, and more. It queries the database for various metrics and returns them in a structured JSON format for frontend consumption.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { Router } = require("express");
const { stmts, db } = require("../db");
const { parseSources } = require("../lib/source-filter");
const { parseProviders } = require("../lib/provider-filter");
const scoped = require("../lib/scoped-stats");
const { parseTimeRange } = require("../lib/time-range");

const { calculateProviderCost } = require("./pricing");

const router = Router();

router.get("/", (req, res) => {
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
  const sources = parseSources(req);
  const providers = parseProviders(req);
  const isScoped = !!sources || !!providers;
  const dynamic = isScoped || !!range;
  const tokenTotals = dynamic
    ? scoped.tokenTotals(db, sources, providers, range)
    : stmts.getTokenTotals.get();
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

  // Calculate total cost across all sessions
  const pricingRules = stmts.listPricing.all();
  const gptPricingRules = stmts.listGptPricing.all();
  const cursorPricingRules = stmts.listCursorPricing.all();
  // Join the owning session's start date so each bucket is priced at the rate
  // effective when it was used (date-effective promo rates, e.g. Sonnet 5 intro).
  const allTokenUsage = dynamic
    ? scoped.scopedTokenUsageWithDate(db, sources, providers, range)
    : db
        .prepare(
          "SELECT tu.*, s.provider, DATE(s.started_at) as date FROM token_usage tu JOIN sessions s ON s.id = tu.session_id"
        )
        .all();

  const totalCost = calculateProviderCost(
    allTokenUsage,
    pricingRules,
    gptPricingRules,
    cursorPricingRules
  ).total_cost;

  // Daily token-consumption series for the activity heatmap's token mode.
  // Aggregated from the already-fetched token rows (their `date` is the owning
  // session's start date — token_usage rows carry no per-request timestamp),
  // so scope, provider, and time-range filters apply identically.
  const dailyTokensMap = new Map();
  for (const row of allTokenUsage) {
    if (!row.date) continue;
    dailyTokensMap.set(
      row.date,
      (dailyTokensMap.get(row.date) || 0) +
        row.input_tokens +
        row.output_tokens +
        row.cache_read_tokens +
        row.cache_write_tokens
    );
  }
  const dailyTokens = [...dailyTokensMap.entries()]
    .map(([date, tokens]) => ({ date, tokens }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  res.json({
    tokens: {
      total_input: tokenTotals?.total_input ?? 0,
      total_output: tokenTotals?.total_output ?? 0,
      total_cache_read: tokenTotals?.total_cache_read ?? 0,
      total_cache_write: tokenTotals?.total_cache_write ?? 0,
    },
    total_cost: totalCost,
    tool_usage: toolUsage,
    daily_events: dailyEvents,
    daily_tokens: dailyTokens,
    daily_sessions: dailySessions,
    agent_types: agentTypes,
    event_types: eventTypes,
    avg_events_per_session: avgEvents?.avg ?? 0,
    total_subagents: totalSubagents?.count ?? 0,
    overview,
    agents_by_status: Object.fromEntries(agentsByStatus.map((r) => [r.status, r.count])),
    sessions_by_status: Object.fromEntries(sessionsByStatus.map((r) => [r.status, r.count])),
  });
});

module.exports = router;
