/**
 * @file Authenticated Work Memory index, scoped search and Work Overview endpoints.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { automaticHistoryScansEnabled } = require("../lib/history-scan-policy");
const { Router } = require("express");
const { db } = require("../db");
const { parseSources } = require("../lib/source-filter");
const { parseProviders } = require("../lib/provider-filter");
const { createWorkMemory } = require("../lib/work-memory/service");
const { createWorkItems, ItemError } = require("../lib/work-memory/items");
const { createAnalysis } = require("../lib/work-memory/analysis");
const { mountWorkItemRoutes } = require("./work-memory-items");
const { canonicalDirectory } = require("../lib/work-memory/privacy");

const memory = Router();
const overview = Router();
const service = createWorkMemory(db);
const UID = /^wm1_(?:[0-9a-f]{64}|[0-9a-f-]{36})$/;
const REVISION = /^[0-9a-f]{64}$/;

function scope(req) {
  return { sources: parseSources(req), providers: parseProviders(req) };
}

function validScope(req) {
  return (
    (req.query.sources === undefined || parseSources(req)) &&
    (req.query.providers === undefined || parseProviders(req))
  );
}

function responseHeaders(_req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

function invalid(res) {
  return res
    .status(400)
    .json({ error: { code: "INVALID_INPUT", message: "Invalid Work Memory request" } });
}

function dateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value) ? value : null;
}

function boundedNumber(value, fallback, max, min = 0) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

memory.use(responseHeaders);
const items = createWorkItems(db, service, () => require("./analytics").peekOrca());
const analysis = createAnalysis(db, service, items);
mountWorkItemRoutes(memory, items, scope, validScope);
function analysisRoute(action) {
  return async (req, res, next) => {
    if (!validScope(req)) return invalid(res);
    try {
      return res.json(await action(scope(req), req));
    } catch (error) {
      if (error instanceof ItemError)
        return res.status(error.status).json({
          error: { code: error.code, message: error.code },
        });
      return next(error);
    }
  };
}
memory.get(
  "/analysis",
  analysisRoute((selection) => analysis.status(selection))
);
memory.get(
  "/analysis/preview",
  analysisRoute((selection) => analysis.preview(selection))
);
memory.post(
  "/analysis/configure",
  analysisRoute((selection, req) => {
    if (req.body?.confirm !== true) throw new ItemError(400, "ANALYSIS_INVALID_SETTINGS");
    const result = analysis.configure(selection, req.body);
    analysis.start();
    return result;
  })
);
memory.post(
  "/analysis/control/:action",
  analysisRoute((selection, req) => {
    if (req.body?.confirm !== true) throw new ItemError(400, "ANALYSIS_INVALID_SETTINGS");
    return analysis.control(selection, req.params.action);
  })
);
memory.get(
  "/analysis/reviews",
  analysisRoute((selection, req) => {
    const offset = boundedNumber(req.query.offset, 0, 100000);
    if (offset === null) throw new ItemError(400, "ANALYSIS_INVALID_SETTINGS");
    return analysis.reviews(selection, offset);
  })
);
memory.post(
  "/analysis/reviews/:id",
  analysisRoute((selection, req) => {
    if (!REVISION.test(req.params.id) || !Number.isSafeInteger(req.body?.version))
      throw new ItemError(400, "ANALYSIS_INVALID_SETTINGS");
    return analysis.review(selection, req.params.id, req.body);
  })
);
memory.get(
  "/analysis/summary/:id",
  analysisRoute((selection, req) => {
    const offset = boundedNumber(req.query.offset, 0, 100000);
    if (offset === null || !/^[a-f0-9-]{36}$/.test(req.params.id))
      throw new ItemError(400, "ANALYSIS_INVALID_SETTINGS");
    return analysis.summary(selection, req.params.id, offset);
  })
);
overview.use(responseHeaders);
memory.get("/evidence-candidates/:sessionId", (req, res) => {
  const before = boundedNumber(
    req.query.cursor,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
    1
  );
  if (!validScope(req) || req.params.sessionId.length > 256 || before === null) return invalid(res);
  return res.json(service.candidates(scope(req), req.params.sessionId, before));
});
memory.get("/search", async (req, res, next) => {
  const { q = "", cursor, day, type = "prompts" } = req.query;
  const before = boundedNumber(cursor, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 1);
  const date = dateOnly(day);
  if (
    !validScope(req) ||
    typeof q !== "string" ||
    q.length > 256 ||
    q.includes("\0") ||
    (!q.trim() && !date) ||
    (day !== undefined && !date) ||
    before === null ||
    type !== "prompts"
  ) {
    return invalid(res);
  }
  try {
    res.json(
      await service.search(scope(req), { query: q.trim().normalize("NFC"), before, day: date })
    );
  } catch (error) {
    next(error);
  }
});
memory.get("/index/status", (req, res) => {
  if (!validScope(req)) return invalid(res);
  res.json(service.status(scope(req)));
});
memory.get("/index/exclusions", (_req, res) => {
  res.json({ directories: service.exclusions() });
});
memory.put("/index/exclusions", (req, res) => {
  const input = req.body?.directories;
  if (
    req.body?.confirm !== true ||
    !Array.isArray(input) ||
    input.length > 100 ||
    input.some((entry) => typeof entry !== "string" || entry.length > 1024)
  )
    return invalid(res);
  const directories = [...new Set(input.map(canonicalDirectory))];
  if (directories.some((directory) => directory === null)) return invalid(res);
  return res.json({ directories: service.setExclusions(directories) });
});
memory.get("/index/authorization/:action", (req, res) => {
  const { action } = req.params;
  if (!validScope(req) || !["backfill", "reauthorize"].includes(action)) return invalid(res);
  return res.json(service.preview(action, scope(req)));
});
for (const action of ["backfill", "reauthorize", "pause", "resume", "clear"]) {
  memory.post("/index/" + action, (req, res) => {
    if (!validScope(req) || req.body?.confirm !== true) return invalid(res);
    const receipt = req.body.receipt;
    if (
      ["backfill", "reauthorize"].includes(action) &&
      (typeof receipt !== "string" || !REVISION.test(receipt))
    )
      return invalid(res);
    if (!service.control(action, scope(req), receipt)) {
      return res.status(409).json({
        error: {
          code: "AUTHORIZATION_CHANGED",
          message: "The authorization scope changed. Review the current scope again.",
        },
      });
    }
    return res.status(202).json(service.status(scope(req)));
  });
}
overview.get("/", (req, res) => {
  const { from } = req.query;
  const now = new Date();
  const defaultStart = new Date(now.valueOf() - 13 * 86_400_000).toISOString().slice(0, 10);
  const monthStart = from === undefined ? defaultStart : dateOnly(from);
  if (!validScope(req) || !monthStart) return invalid(res);
  res.json(service.overview(scope(req), monthStart));
});

async function aroundMessage(req, res, session) {
  const {
    around_message_id: messageId,
    agent_id: agentId = "main",
    run_id: runId = "",
    before_count: older,
    after_count: newer,
    context_cursor: cursor,
    direction,
    revision: version,
    source_identity: sourceIdentity,
    start,
    end,
  } = req.query;
  const before = boundedNumber(older, 10, 30);
  const after = boundedNumber(newer, 10, 30);
  const startOffset = boundedNumber(start, undefined, 262144);
  const endOffset = boundedNumber(end, undefined, 262144);
  if (
    !validScope(req) ||
    typeof messageId !== "string" ||
    !UID.test(messageId) ||
    typeof agentId !== "string" ||
    agentId.length > 128 ||
    typeof runId !== "string" ||
    runId.length > 128 ||
    before === null ||
    after === null ||
    (cursor !== undefined &&
      (typeof cursor !== "string" ||
        !UID.test(cursor) ||
        !["before", "after"].includes(direction))) ||
    (version !== undefined && (typeof version !== "string" || !REVISION.test(version))) ||
    (sourceIdentity !== undefined &&
      (typeof sourceIdentity !== "string" || !REVISION.test(sourceIdentity))) ||
    startOffset === null ||
    endOffset === null ||
    ((start !== undefined || end !== undefined) &&
      (startOffset === undefined || endOffset === undefined || !version))
  ) {
    return invalid(res);
  }
  res.set("Cache-Control", "no-store");
  const span = startOffset === undefined ? null : [startOffset, endOffset];
  const result = await service.context(session, {
    messageId,
    agentId,
    runId,
    before,
    after,
    cursor,
    direction,
    version,
    sourceIdentity,
    span,
  });
  const { stream, generation, ...response } = result;
  if (
    stream &&
    (generation !== service.readGeneration() || !service.canReadStream(stream, sourceIdentity))
  )
    return res.json({ status: "unavailable" });
  return res.json(response);
}

module.exports = {
  memory,
  overview,
  aroundMessage,
  start() {
    if (automaticHistoryScansEnabled()) service.start();
    analysis.start();
  },
  notify: service.notify,
};
