/**
 * @file Discovers local transcript artifacts and normalizes attributable provider messages.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const fs = require("node:fs/promises");
const path = require("node:path");
const {
  getTranscriptPath,
  findTranscriptPath,
  getSnapshotTranscriptPath,
  getTranscriptSnapshotDir,
} = require("../claude-home");
const { getCursorSnapshotDir, getCursorSnapshotPath } = require("../cursor-home");
const { pickMoreComplete, resolveSnapshotFile } = require("../snapshot-store");
const { parseCursorMessage } = require("../cursor-transcript");

const SUPPORTED = new Set(["claude", "codex", "cursor"]);
const COMPRESSED = /\.(?:gz|zst)$/;
const HARNESS =
  /^(?:<\/?(?:environment_context|turn_aborted|subagent_notification|system-reminder|task-notification|command-name|command-args|local-command-[^>\s]*)(?:[>\s-])|\[SYSTEM NOTIFICATION|# AGENTS\.md instructions\b)/i;

function explicitOrigin(value) {
  if (value && typeof value === "object") {
    if (Object.hasOwn(value, "subagent")) return "delegated";
    return explicitOrigin(value.kind ?? value.type);
  }
  if (typeof value !== "string") return null;
  const kind = value.toLowerCase().replace(/[-_]/g, "");
  if (["human", "user", "interactive"].includes(kind)) return "human";
  if (["scheduled", "scheduler", "bot", "orca", "automation"].includes(kind)) return "bot";
  if (["subagent", "agent", "delegated", "orchestrator"].includes(kind)) return "delegated";
  if (["system", "tool", "harness"].includes(kind)) return "system";
  return null;
}

function sessionOrigin(session) {
  let metadata;
  try {
    metadata = JSON.parse(session.metadata || "{}") ?? {};
  } catch {
    return "unknown";
  }
  if (metadata.orca_task_id || metadata.dispatch_id || metadata.bot_run_id) return "bot";
  return explicitOrigin(metadata.origin ?? metadata.initiator) ?? "unknown";
}

function codexOrigin(record, known) {
  if (record.type !== "session_meta" || known === "bot" || known === "delegated") return known;
  const source = record.payload?.source;
  if (["codex_exec", "codex-exec"].includes(record.payload?.originator)) return "unknown";
  const origin = explicitOrigin(record.payload?.origin) ?? explicitOrigin(source);
  if (origin) return origin;
  if (["cli", "vscode", "appServer", "app-server", "desktop", "tui"].includes(source))
    return "human";
  return known;
}

function asText(value) {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .filter((block) => ["text", "input_text", "output_text"].includes(block?.type))
    .map((block) => (typeof block.text === "string" ? block.text : ""))
    .join("\n");
}

function originFor(record, stream, fallback) {
  if (stream.origin === "bot" || stream.origin === "delegated") return stream.origin;
  const hint = record.origin ?? record.promptSource;
  return explicitOrigin(hint) ?? (hint == null ? fallback : "unknown");
}

function claudeMessage(record, stream) {
  if (record.type === "attachment" && record.attachment?.type === "queued_command") {
    const attachment = record.attachment;
    return {
      role: "user",
      origin: originFor(attachment, stream, "unknown"),
      text: attachment.prompt,
    };
  }
  if (record.type !== "user" && record.type !== "assistant") return null;
  const blocks = record.message?.content;
  const text = asText(blocks);
  if (record.type === "assistant") return { role: "assistant", origin: "agent", text };
  if (
    record.toolUseResult !== undefined ||
    record.isMeta ||
    record.isCompactSummary ||
    HARNESS.test(text.trimStart())
  )
    return null;
  if (Array.isArray(blocks) && blocks.some((block) => block?.type === "tool_result")) return null;
  const fallback = stream.agent_id === "main" && !record.isSidechain ? "human" : "delegated";
  return { role: "user", origin: originFor(record, stream, fallback), text };
}

function codexTurn(record) {
  const payload = record.payload;
  const event = record.type === "event_msg" ? payload?.type : null;
  const context = record.type === "turn_context";
  const end = event === "task_complete" || event === "turn_complete";
  const start = event === "task_started" || event === "turn_started";
  const abort = event === "turn_aborted";
  if (!context && record.type !== "response_item" && record.type !== "event_msg") return null;
  const ids = [
    record.turn_id,
    payload?.turn_id,
    payload?.internal_chat_message_metadata_passthrough?.turn_id,
  ].filter((id) => typeof id === "string" && id.length > 0);
  const id = ids[0] || null;
  if (!id && !end && !start && !context && !abort) return null;
  if (ids.some((candidate) => candidate !== id)) return { id: null, signal: "uncertain" };
  return { id, signal: end ? "end" : start || context ? "start" : abort ? "uncertain" : null };
}

function codexMessage(record, stream) {
  const item = record.payload;
  if (record.type === "event_msg" && item?.type === "user_message") {
    return {
      role: "user",
      origin: originFor(item, stream, stream.origin),
      kind: "event",
      turnId: codexTurn(record)?.id,
      text: item.message,
    };
  }
  if (record.type !== "response_item" || item?.type !== "message") return null;
  if (item.role !== "user" && item.role !== "assistant") return null;
  const metadata = item.internal_chat_message_metadata_passthrough;
  const humanKind = metadata?.content_item_kinds?.includes?.("user.text");
  if (item.role === "user" && !humanKind) return null;
  return {
    role: item.role,
    origin: item.role === "assistant" ? "agent" : originFor(item, stream, stream.origin),
    kind: "response",
    turnId: codexTurn(record)?.id,
    nativeId: item.id,
    text: asText(item.content),
  };
}

function cursorMessage(record, stream) {
  const message = parseCursorMessage(record, 0, stream.agent_id !== "main", Infinity);
  if (!message) return null;
  const attributed = /<user_query>[\s\S]*?<\/user_query>/i.test(asText(record.message?.content));
  const fallback =
    message.sender === "orchestrator" ? "delegated" : attributed ? "human" : "unknown";
  return {
    role: message.type,
    origin: message.type === "assistant" ? "agent" : originFor(record, stream, fallback),
    timestamp: message.timestamp,
    text: asText(message.content),
  };
}

function normalize(record, stream) {
  const message =
    stream.provider === "codex"
      ? codexMessage(record, stream)
      : stream.provider === "cursor"
        ? cursorMessage(record, stream)
        : claudeMessage(record, stream);
  if (typeof message?.text !== "string" || !message.text.trim()) return null;
  const text = message.text.replace(/\r\n?/g, "\n").normalize("NFC");
  if (message.role === "user" && HARNESS.test(text.trimStart())) return null;
  const timestamp = Date.parse(
    message.timestamp || record.timestamp || record.attachment?.timestamp
  );
  const nativeId = message.nativeId ?? record.uuid;
  const parentId = record.parentUuid ?? record.parent_id ?? record.payload?.parent_id;
  return {
    role: message.role,
    origin: message.origin,
    text,
    nativeId: typeof nativeId === "string" && nativeId ? nativeId : null,
    parentId: typeof parentId === "string" && parentId ? parentId : null,
    timestamp: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null,
    kind: message.kind || null,
    turnId: typeof message.turnId === "string" && message.turnId ? message.turnId : null,
  };
}

// Mark transcript boundaries even when the message cannot be represented as searchable text.
function isUserBoundary(record, stream) {
  if (stream.provider === "claude") return claudeMessage(record, stream)?.role === "user";
  if (stream.provider === "codex") {
    if (record.type === "event_msg") return record.payload?.type === "user_message";
    return (
      record.type === "response_item" &&
      record.payload?.type === "message" &&
      record.payload.role === "user"
    );
  }
  return (
    record.role === "user" ||
    record.type === "user" ||
    record.message?.role === "user" ||
    cursorMessage(record, stream)?.role === "user"
  );
}

async function entries(dir) {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
    throw error;
  }
}

async function addAgents(streams, directory, runId = "") {
  for (const entry of await entries(directory)) {
    if (entry.isDirectory() && entry.name === "workflows" && !runId) {
      const workflows = path.join(directory, entry.name);
      for (const run of await entries(workflows)) {
        if (run.isDirectory()) await addAgents(streams, path.join(workflows, run.name), run.name);
      }
    }
    if (!entry.isFile()) continue;
    const id = /^agent-(.+)\.jsonl(?:\.gz)?$/.exec(entry.name)?.[1];
    if (!id) continue;
    const key = JSON.stringify([id, runId]);
    const file = resolveSnapshotFile(path.join(directory, entry.name.replace(/\.gz$/, "")));
    streams.set(key, {
      agent_id: id,
      run_id: runId,
      path: pickMoreComplete(streams.get(key)?.path, file),
    });
  }
}

async function discover(session) {
  const streams = new Map();
  const stored = session.transcript_path;
  let main = null;
  if (session.provider === "codex") {
    main =
      stored &&
      (
        await fs.stat(stored).catch((error) => {
          if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
          return null;
        })
      )?.isFile()
        ? stored
        : null;
  } else if (session.provider === "claude") {
    // Remote rows may only use their recorded mirror or their ID's snapshot,
    // never a local Claude project search for a potentially colliding ID.
    const live =
      (stored && resolveSnapshotFile(stored)) ||
      (session.source === "local" &&
        (getTranscriptPath(session.id, session.cwd) || findTranscriptPath(session.id)));
    main = pickMoreComplete(live, getSnapshotTranscriptPath(session.id));
    if (live) await addAgents(streams, path.join(path.dirname(live), session.id, "subagents"));
    await addAgents(streams, path.join(getTranscriptSnapshotDir(), session.id, "subagents"));
  } else if (session.provider === "cursor" && session.source === "local") {
    const live = stored && resolveSnapshotFile(stored);
    main = pickMoreComplete(live, getCursorSnapshotPath(session.id));
    if (live) await addAgents(streams, path.join(path.dirname(live), "subagents"));
    await addAgents(streams, path.join(getCursorSnapshotDir(), session.id, "subagents"));
  }
  return [{ path: main, agent_id: "main", run_id: "" }, ...streams.values()];
}

module.exports = {
  COMPRESSED,
  SUPPORTED,
  codexOrigin,
  codexTurn,
  discover,
  isUserBoundary,
  normalize,
  sessionOrigin,
};
