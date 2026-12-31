/**
 * @file Work Memory's scoped item, correction, and export HTTP contracts.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { ItemError, STATES } = require("../lib/work-memory/items");
const { redact } = require("../lib/work-memory/export-redaction");

const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MESSAGE = /^wm1_(?:[a-f0-9]{64}|[a-f0-9-]{36})$/;
const REVISION = /^[a-f0-9]{64}$/;
const MODES = new Set(["all", "inputs", "handoff"]);

function validVersion(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function anchor(input) {
  if (
    !input ||
    typeof input.session_id !== "string" ||
    !input.session_id ||
    input.session_id.length > 256 ||
    typeof input.message_id !== "string" ||
    !MESSAGE.test(input.message_id) ||
    typeof input.revision !== "string" ||
    !REVISION.test(input.revision) ||
    typeof input.source_identity !== "string" ||
    !REVISION.test(input.source_identity) ||
    (input.agent_id !== undefined &&
      (typeof input.agent_id !== "string" || input.agent_id.length > 128)) ||
    (input.run_id != null && (typeof input.run_id !== "string" || input.run_id.length > 128))
  ) {
    throw new ItemError(400, "INVALID_EVIDENCE");
  }
  const span = input.span ?? null;
  if (
    span !== null &&
    (!Array.isArray(span) ||
      span.length !== 2 ||
      !span.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 262144) ||
      span[0] >= span[1])
  ) {
    throw new ItemError(400, "INVALID_EVIDENCE");
  }
  return {
    sessionId: input.session_id,
    messageId: input.message_id,
    version: input.revision,
    sourceIdentity: input.source_identity,
    agentId: input.agent_id || "main",
    runId: input.run_id || "",
    span,
  };
}

function fenced(text) {
  const longest = (text.match(/~+/g) || []).reduce((n, run) => Math.max(n, run.length), 2);
  const fence = "~".repeat(longest + 1);
  return fence + "text\n" + text + "\n" + fence;
}

function exportFile(result, format) {
  const { item, timeline } = result;
  const filename = "work-item-" + item.id + (format === "md" ? ".md" : ".json");
  if (format === "json")
    return {
      filename,
      mime: "application/json",
      content: JSON.stringify({ item, evidence: timeline }, null, 2) + "\n",
    };
  const parts = [
    "# Work item",
    fenced(item.title),
    fenced(item.objective),
    "Status: " + item.status,
    ...(item.projects.length ? ["Projects", fenced(item.projects.join("\n"))] : []),
    ...(item.tags.length ? ["Tags", fenced(item.tags.join("\n"))] : []),
  ];
  const seen = new Set();
  for (const entry of timeline) {
    parts.push("## Evidence " + entry.id);
    if (entry.status !== "ok") {
      parts.push("Availability: " + entry.status);
      continue;
    }
    if (entry.incomplete) parts.push("Availability: incomplete turn");
    for (const message of entry.messages) {
      const key = JSON.stringify([
        message.session_id,
        message.agent_id,
        message.run_id,
        message.message_id,
        message.revision,
        message.start,
        message.end,
      ]);
      if (seen.has(key)) continue;
      seen.add(key);
      const params = new URLSearchParams({
        tab: "conversation",
        message_id: message.message_id,
        revision: message.revision,
        source_identity: message.source_identity,
        agent_id: message.agent_id,
      });
      if (message.run_id) params.set("run_id", message.run_id);
      if (message.start !== null) {
        params.set("start", String(message.start));
        params.set("end", String(message.end));
      }
      parts.push(
        "[Original message](/sessions/" +
          encodeURIComponent(message.session_id) +
          "?" +
          params +
          ")",
        fenced(message.text)
      );
    }
  }
  return { filename, mime: "text/markdown", content: parts.join("\n\n") + "\n" };
}

function mountWorkItemRoutes(router, items, scope, validScope) {
  function handle(action, { mutating = false, creating = false } = {}) {
    return async (req, res, next) => {
      try {
        if (
          !validScope(req) ||
          (req.params.id !== undefined && !ID.test(req.params.id)) ||
          (mutating && !validVersion(req.body?.version))
        )
          throw new ItemError(400, "INVALID_ITEM");
        const data = await action(scope(req), req);
        return res.status(creating ? 201 : 200).json(data);
      } catch (error) {
        if (error instanceof ItemError) {
          return res
            .status(error.status)
            .json({ error: { code: error.code, message: error.code } });
        }
        next(error);
      }
    };
  }

  router.get(
    "/items",
    handle((selection, req) => {
      const filters = {};
      for (const name of ["status", "tag", "project", "q", "recent", "cursor"]) {
        const value = req.query[name];
        if (value !== undefined && (typeof value !== "string" || value.length > 240))
          throw new ItemError(400, "INVALID_ITEM");
        filters[name] = value || null;
      }
      if (filters.status && !STATES.has(filters.status)) throw new ItemError(400, "INVALID_ITEM");
      if (filters.recent) {
        const date = new Date(filters.recent);
        if (!Number.isFinite(date.valueOf())) throw new ItemError(400, "INVALID_ITEM");
        filters.recent = date.toISOString();
      }
      return items.list(selection, filters);
    })
  );
  router.post(
    "/items",
    handle((selection, req) => items.create(selection, req.body || {}), { creating: true })
  );
  router.get(
    "/items/:id",
    handle((selection, req) => {
      const offset = Number(req.query.offset ?? 0);
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000)
        throw new ItemError(400, "INVALID_ITEM");
      const evidenceId = req.query.evidence_id;
      const refOffset = Number(req.query.ref_offset ?? 0);
      if (
        (evidenceId !== undefined && (typeof evidenceId !== "string" || !ID.test(evidenceId))) ||
        !Number.isSafeInteger(refOffset) ||
        refOffset < 0 ||
        refOffset > 1024 ||
        (!evidenceId && refOffset)
      )
        throw new ItemError(400, "INVALID_EVIDENCE");
      return items.detail(selection, req.params.id, { offset, evidenceId, refOffset });
    })
  );
  router.patch(
    "/items/:id",
    handle((selection, req) => items.update(selection, req.params.id, req.body.version, req.body), {
      mutating: true,
    })
  );
  router.post(
    "/items/:id/evidence",
    handle(
      (selection, req) =>
        items.link(selection, req.params.id, req.body.version, anchor(req.body.anchor)),
      { mutating: true }
    )
  );
  for (const [name, method] of [
    ["decision", "decide"],
    ["split", "split"],
    ["merge", "merge"],
    ["move", "move"],
    ["undo", "undo"],
  ]) {
    router.post(
      "/items/:id/" + name,
      handle(
        (selection, req) => {
          const input = req.body;
          if (
            (name === "merge" || name === "move") &&
            (!ID.test(input.target_id || "") || !validVersion(input.target_version))
          )
            throw new ItemError(400, "INVALID_ITEM");
          if (name === "undo" && !ID.test(input.change_id || ""))
            throw new ItemError(400, "INVALID_ITEM");
          return items[method](
            selection,
            req.params.id,
            input.version,
            name === "undo" ? input.change_id : input
          );
        },
        { mutating: true }
      )
    );
  }
  router.get(
    "/items/:id/export",
    handle(async (selection, req) => {
      const { format = "md", mode = "all", redaction = "standard", preview } = req.query;
      if (
        !["md", "json"].includes(format) ||
        !MODES.has(mode) ||
        !["standard", "original"].includes(redaction) ||
        (preview !== undefined && preview !== "true") ||
        (redaction === "original" && req.query.confirm_original !== "true")
      )
        throw new ItemError(400, "INVALID_ITEM");
      const bodyStats = { redactions: 0 };
      const result = await items.detail(selection, req.params.id, {
        exportMode: mode,
        bodyStats,
        original: redaction === "original" && preview !== "true",
      });
      const summary = {
        mode,
        sources: selection.sources,
        providers: selection.providers,
        included: result.timeline.filter((entry) => entry.status === "ok" && entry.messages.length)
          .length,
        missing: result.timeline.filter((entry) => entry.status !== "ok").length,
        incomplete: result.timeline.filter((entry) => entry.incomplete).length,
        redactions: 0,
      };
      const filtered = {
        item: redact(result.item, summary),
        timeline: result.timeline.map(({ messages, ...entry }) => ({
          ...redact(entry, summary),
          ...(messages && {
            messages: messages.map(({ text, ...message }) => ({
              ...redact(message, summary),
              text,
            })),
          }),
        })),
      };
      summary.redactions += bodyStats.redactions;
      if (preview === "true") return summary;
      return { ...exportFile(redaction === "original" ? result : filtered, format), summary };
    })
  );
}

module.exports = { mountWorkItemRoutes };
