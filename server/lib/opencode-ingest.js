/**
 * @file Ingests OpenCode sessions from a snapshot of its local store (see
 * opencode-snapshot.js for what the snapshot contains): one dashboard session
 * per OpenCode session with its title, directory and per-model token usage,
 * plus the user's prompts and tool calls as events. Upserts are keyed by the
 * OpenCode ids, so repeated syncs never duplicate rows, and a session whose
 * content is unchanged since the last sync is skipped without writing.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const BUSY_TIMEOUT_MS = 250;
const MAX_PROMPT_PREVIEW = 500;
// A session OpenCode wrote to within this window is still considered live; the
// mirror stops advancing once the remote session ends, like the transcript legs.
const DEFAULT_ACTIVE_WINDOW_MS = 10 * 60 * 1000;
const AGENT_NAME = "OpenCode";
const EVENT_USER_MESSAGE = "opencode_user_message";
const EVENT_TOOL_CALL = "opencode_tool_call";

let openReadOnly;

/** Pick a SQLite driver once, preferring better-sqlite3 like server/db.js. */
function readOnlyOpener() {
  if (openReadOnly !== undefined) return openReadOnly;
  openReadOnly = null;
  try {
    const Database = require("better-sqlite3");
    // The native addon loads lazily; probe it so an ABI mismatch falls back.
    new Database(":memory:").close();
    openReadOnly = (filePath) =>
      new Database(filePath, { readonly: true, fileMustExist: true, timeout: BUSY_TIMEOUT_MS });
  } catch {
    try {
      const { DatabaseSync } = require("node:sqlite");
      openReadOnly = (filePath) => new DatabaseSync(filePath, { readOnly: true });
    } catch {
      // No SQLite driver: OpenCode sessions stay unavailable.
    }
  }
  return openReadOnly;
}

/** Parsed JSON object from a column, or `{}` for anything else. */
function jsonObject(value) {
  if (typeof value !== "string" || !value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Non-empty trimmed string, or null. */
function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Finite non-negative number, or 0. */
function count(value) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/** Millisecond epoch as ISO-8601, or null. */
function toIso(ms) {
  return ms > 0 ? new Date(ms).toISOString() : null;
}

/**
 * Turn a snapshot into plain session records. Pure reading: nothing here
 * touches the dashboard database.
 *
 * @param {object} store read-only connection to the snapshot
 * @param {{now?:number, activeWindowMs?:number}} [options]
 */
function readOpencodeSessions(store, options = {}) {
  const now = options.now ?? Date.now();
  const activeWindowMs = options.activeWindowMs ?? DEFAULT_ACTIVE_WINDOW_MS;
  const sessions = new Map();
  for (const row of store.prepare("SELECT * FROM session ORDER BY time_created, id").all()) {
    const id = text(row.id);
    if (!id) continue;
    sessions.set(id, {
      id,
      title: text(row.title),
      directory: text(row.directory),
      parentId: text(row.parent_id),
      archived: count(row.time_archived) > 0,
      startedMs: count(row.time_created),
      lastActivityMs: count(row.time_updated),
      model: null,
      usage: new Map(),
      messages: 0,
      parts: 0,
      prompts: [],
      tools: [],
    });
  }

  for (const row of store.prepare("SELECT * FROM message ORDER BY time_created, id").all()) {
    const session = sessions.get(row.session_id);
    if (!session) continue;
    const data = jsonObject(row.data);
    session.messages += 1;
    session.lastActivityMs = Math.max(
      session.lastActivityMs,
      count(row.time_updated),
      count(data.time?.created),
      count(data.time?.completed)
    );
    if (data.role === "user") {
      session.prompts.push({
        id: row.id,
        text: "",
        at: toIso(count(data.time?.created) || count(row.time_created)),
      });
      continue;
    }
    if (data.role !== "assistant" || !text(data.modelID)) continue;
    const tokens = data.tokens && typeof data.tokens === "object" ? data.tokens : {};
    const cache = tokens.cache && typeof tokens.cache === "object" ? tokens.cache : {};
    const usage = session.usage.get(data.modelID) || {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
    };
    // OpenCode reports reasoning tokens apart from output; the dashboard has
    // no reasoning column, so they are kept with output.
    usage.input += count(tokens.input);
    usage.output += count(tokens.output) + count(tokens.reasoning);
    usage.cacheRead += count(cache.read);
    usage.cacheWrite += count(cache.write);
    session.usage.set(data.modelID, usage);
    // The newest assistant message names the model the session is on now.
    session.model = data.modelID;
  }

  const promptById = new Map();
  for (const session of sessions.values()) {
    for (const prompt of session.prompts) promptById.set(prompt.id, prompt);
  }
  for (const row of store.prepare("SELECT * FROM part ORDER BY time_created, id").all()) {
    const session = sessions.get(row.session_id);
    if (!session) continue;
    const data = jsonObject(row.data);
    session.parts += 1;
    session.lastActivityMs = Math.max(session.lastActivityMs, count(row.time_updated));
    if (data.type === "text") {
      const prompt = promptById.get(row.message_id);
      if (prompt) prompt.text = text(data.text) || "";
    } else if (data.type === "tool") {
      const state = data.state && typeof data.state === "object" ? data.state : {};
      const tool = text(data.tool) || "unknown";
      session.tools.push({
        callId: text(data.callID) || row.id,
        tool,
        status: text(state.status) || "unknown",
        summary: (text(state.title) || tool).slice(0, MAX_PROMPT_PREVIEW),
        at: toIso(count(state.time?.start) || count(row.time_created)),
        error: text(state.error)?.slice(0, 500) || null,
      });
    }
  }

  return [...sessions.values()].map((session) => {
    const prompts = session.prompts.filter((prompt) => prompt.text);
    const firstPrompt = prompts[0] ? prompts[0].text : "";
    const active = !session.archived && now - session.lastActivityMs < activeWindowMs;
    return {
      id: session.id,
      name: session.title || firstPrompt.slice(0, 80) || `${AGENT_NAME} · ${session.id.slice(-8)}`,
      status: active ? "active" : "completed",
      cwd: session.directory,
      model: session.model || "unknown",
      startedAt: toIso(session.startedMs),
      endedAt: active ? null : toIso(session.lastActivityMs || session.startedMs),
      task: firstPrompt.slice(0, MAX_PROMPT_PREVIEW) || null,
      preview:
        prompts
          .slice(-2)
          .map((prompt) => prompt.text.slice(0, MAX_PROMPT_PREVIEW / 2))
          .join("\n") || null,
      usage: session.usage,
      prompts,
      tools: session.tools,
      parentId: session.parentId,
      // What the dashboard stored last time: equal fingerprint means nothing
      // this import writes would change.
      fingerprint: [session.lastActivityMs, session.messages, session.parts, active ? 1 : 0].join(
        ":"
      ),
    };
  });
}

/** Does this existing row belong to the given source (id, or matching origin mark)? */
function isOwnedBy(existing, source, originKey) {
  if ((existing.provider || "claude") !== "opencode") return false;
  const current = existing.source || "local";
  if (current === source) return true;
  return current === "local" && jsonObject(existing.metadata).origin_host === originKey;
}

/** Bring the session's main agent in line with the snapshot. */
function syncAgent(dbModule, session, agentStatus) {
  const { stmts } = dbModule;
  const agentId = `opencode:${session.id}`;
  const agent = stmts.getAgent.get(agentId);
  if (!agent) {
    stmts.insertAgent.run(
      agentId,
      session.id,
      AGENT_NAME,
      "main",
      null,
      agentStatus,
      session.task,
      null,
      null
    );
    return;
  }
  if (agentStatus === "working" && agent.ended_at) stmts.reactivateAgent.run(agentId);
  stmts.updateAgent.run(
    null,
    agentStatus,
    session.task,
    null,
    agentStatus === "completed" ? session.endedAt : null,
    null,
    agentId
  );
}

/**
 * Write the prompts and tool calls of one session. Existing rows are matched
 * by the id in `data.event_key` and updated only where their content changed.
 */
function syncEvents(dbModule, session, agentId) {
  const { db, stmts } = dbModule;
  const fallbackAt = new Date().toISOString();
  const known = new Map();
  for (const row of stmts.listSessionOpencodeEvents.all(session.id)) known.set(row.event_key, row);
  const store = (eventType, eventKey, tool, summary, data, createdAt) => {
    const found = known.get(eventKey);
    const payload = JSON.stringify({ ...data, event_key: eventKey });
    const at = createdAt || fallbackAt;
    if (!found) {
      stmts.insertEventAt.run(session.id, agentId, eventType, tool, summary, payload, at);
    } else if (
      found.tool_name !== tool ||
      found.summary !== summary ||
      found.status !== data.status
    ) {
      stmts.updateEventContent.run(tool, summary, payload, found.id);
    }
  };
  for (const prompt of session.prompts) {
    store(
      EVENT_USER_MESSAGE,
      prompt.id,
      null,
      prompt.text.slice(0, MAX_PROMPT_PREVIEW),
      { provider: "opencode", event: "user_message", timestamp: prompt.at },
      prompt.at
    );
  }
  for (const tool of session.tools) {
    store(
      EVENT_TOOL_CALL,
      tool.callId,
      tool.tool,
      tool.summary,
      {
        provider: "opencode",
        event: "tool_call",
        raw_tool_name: tool.tool,
        status: tool.status,
        error: tool.error,
        timestamp: tool.at,
      },
      tool.at
    );
  }
}

function upsertSession(dbModule, session, existing, source, originKey) {
  const { stmts } = dbModule;
  const metadata = JSON.stringify({
    origin_host: originKey,
    opencode: { fingerprint: session.fingerprint, parent_session_id: session.parentId },
  });
  const agentStatus = session.status === "active" ? "working" : "completed";
  if (!existing) {
    const now = new Date().toISOString();
    stmts.insertOpencodeSession.run(
      session.id,
      session.name,
      session.status,
      session.cwd,
      session.model,
      source,
      session.startedAt || now,
      session.endedAt,
      metadata,
      session.preview
    );
  } else {
    stmts.updateOpencodeSession.run(
      session.name,
      session.status,
      session.cwd,
      session.model,
      session.endedAt,
      metadata,
      session.preview,
      session.id
    );
    if (existing.source !== source) stmts.setSessionSource.run(source, session.id);
  }
  syncAgent(dbModule, session, agentStatus);
  for (const [model, usage] of session.usage) {
    stmts.replaceTokenUsage.run(
      session.id,
      model,
      "standard",
      "global",
      "standard",
      usage.input,
      usage.output,
      usage.cacheRead,
      usage.cacheWrite,
      0,
      0,
      0,
      0
    );
  }
  syncEvents(dbModule, session, `opencode:${session.id}`);
}

/**
 * Upsert every session in a snapshot. Sessions another source owns are left
 * alone and reported; unchanged ones are counted and skipped.
 *
 * @param {object} dbModule require("../db") (or an isolated equivalent)
 * @param {{dbPath:string, source:string, originKey:string, now?:number,
 *          activeWindowMs?:number}} options
 */
function syncOpencodeSessions(dbModule, options) {
  const { dbPath, source, originKey } = options;
  const open = readOnlyOpener();
  if (!open) throw new Error("No SQLite driver available to read the OpenCode snapshot");
  const store = open(dbPath);
  let sessions;
  try {
    sessions = readOpencodeSessions(store, options);
  } finally {
    store.close();
  }

  const { db, stmts } = dbModule;
  const created = [];
  const updated = [];
  const excluded = [];
  let skipped = 0;
  let errors = 0;
  for (const session of sessions) {
    const existing = stmts.getSession.get(session.id);
    if (existing) {
      if (!isOwnedBy(existing, source, originKey)) {
        excluded.push(session.id);
        continue;
      }
      const known = jsonObject(existing.metadata).opencode?.fingerprint === session.fingerprint;
      // A row that fell back to `local` (source deleted without purge) is
      // re-adopted even when unchanged, so it is listed under the source again.
      if (known && existing.status === session.status && existing.source === source) {
        skipped += 1;
        continue;
      }
    }
    db.exec("BEGIN");
    try {
      upsertSession(dbModule, session, existing, source, originKey);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      errors += 1;
      console.warn(`[opencode] session ${session.id} not imported: ${error.message}`);
      continue;
    }
    (existing ? updated : created).push(session.id);
  }
  return { created, updated, skipped, excluded, seen: sessions.length, errors };
}

module.exports = {
  readOpencodeSessions,
  syncOpencodeSessions,
};
