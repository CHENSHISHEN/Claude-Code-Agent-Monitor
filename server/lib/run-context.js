/**
 * @file run-context.js
 * @description Reads a stored session transcript and returns the most recent
 * text-only conversation turns, so the Run Agent chat can display prior
 * context when a run resumes an existing session. Supports Claude/Cursor
 * stream JSONL and Codex rollout JSONL; Antigravity conversations live in
 * per-conversation sqlite blobs that are not cheap to read, so agy returns
 * an empty history (the CLI still carries the context itself). Read-only and
 * best-effort: any failure yields an empty list, never an error surface.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const fs = require("node:fs");

/** Conversation turns returned to the client, capped for UI sanity. */
const MAX_TURNS = 40;
/** Per-message character cap so one huge paste cannot blow up the panel. */
const MAX_MESSAGE_CHARS = 4000;
/** Only the transcript tail is parsed — turns older than this are skipped. */
const TAIL_BYTES = 1024 * 1024;

/**
 * Extract readable text from a Claude-style content value (string or block
 * array). Tool-use / tool-result blocks are intentionally ignored — this is
 * a conversation view, not an event feed.
 */
function claudeText(content) {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .filter((b) => b && b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

/** One Claude/Cursor JSONL entry → a turn, or null when it carries no text. */
function claudeTurn(entry) {
  if (!entry || entry.isMeta || entry.isSidechain) return null;
  if (entry.type === "user") {
    const text = claudeText(entry.message?.content);
    return text ? { role: "user", text, ts: entry.timestamp || null } : null;
  }
  if (entry.type === "assistant") {
    const text = claudeText(entry.message?.content);
    return text ? { role: "assistant", text, ts: entry.timestamp || null } : null;
  }
  return null;
}

/** Extract text from a Codex content array (input_text/output_text items). */
function codexText(content) {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content
    .filter((b) => b && typeof b.text === "string")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

/**
 * One Codex rollout record → a turn, or null. Injected context (AGENTS.md,
 * environment) is skipped via the same content_item_kinds marker the ingest
 * path uses; agent turns prefer response_item messages and fall back to the
 * agent_message event.
 */
function codexTurn(record) {
  if (!record) return null;
  if (record.type === "response_item") {
    const item = record.payload;
    if (item?.type !== "message") return null;
    if (item.role === "user") {
      const kinds = item.internal_chat_message_metadata_passthrough?.content_item_kinds;
      if (!Array.isArray(kinds) || !kinds.includes("user.text")) return null;
      const text = codexText(item.content);
      return text ? { role: "user", text, ts: record.timestamp || null } : null;
    }
    if (item.role === "assistant") {
      const text = codexText(item.content);
      return text ? { role: "assistant", text, ts: record.timestamp || null } : null;
    }
    return null;
  }
  if (record.type === "event_msg") {
    const payload = record.payload || {};
    if (payload.type === "user_message") {
      const text = codexText(payload.message);
      return text ? { role: "user", text, ts: record.timestamp || null } : null;
    }
    if (payload.type === "agent_message") {
      const text = codexText(payload.message);
      return text ? { role: "assistant", text, ts: record.timestamp || null } : null;
    }
  }
  return null;
}

/**
 * Read the transcript's tail and reduce it to recent turns. Consecutive
 * duplicates (Codex emits the same assistant text as event and response
 * item) collapse to one.
 */
function readTurns(filePath, provider) {
  let raw;
  let start = 0;
  try {
    const stat = fs.statSync(filePath);
    start = Math.max(0, stat.size - TAIL_BYTES);
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      raw = buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return { items: [], truncated: false };
  }
  const lines = raw.split("\n");
  // A tail cut can start mid-line; drop the fragment.
  if (start > 0 && lines.length > 0) lines.shift();

  const all = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const turn = provider === "codex" ? codexTurn(parsed) : claudeTurn(parsed);
    if (!turn) continue;
    const prev = all[all.length - 1];
    if (prev && prev.role === turn.role && prev.text === turn.text) continue;
    all.push(turn);
  }
  const truncated = all.length > MAX_TURNS;
  const items = (truncated ? all.slice(-MAX_TURNS) : all).map((turn) => ({
    role: turn.role,
    text:
      turn.text.length > MAX_MESSAGE_CHARS
        ? `${turn.text.slice(0, MAX_MESSAGE_CHARS)}…`
        : turn.text,
    ts: turn.ts,
  }));
  return { items, truncated };
}

/**
 * Build the prior-context payload for a session row.
 *
 * @param {object} session - Row from the sessions table (uses provider +
 *   transcript_path).
 * @returns {{items: Array<{role: string, text: string, ts: string|null}>, truncated: boolean}}
 */
function readRunContext(session) {
  if (!session || !session.transcript_path) return { items: [], truncated: false };
  const provider =
    session.provider === "codex" ? "codex" : session.provider === "agy" ? "agy" : "claude";
  if (provider === "agy") return { items: [], truncated: false };
  return readTurns(session.transcript_path, provider);
}

module.exports = { readRunContext };
