/**
 * @file run-context.test.js
 * @description Tests for lib/run-context.js — the prior-context reader behind
 * GET /run/context/:sessionId. Covers claude JSONL parsing (meta/tool skip),
 * codex rollout parsing (injected-context skip, duplicate collapse), agy
 * empty-history, missing transcripts, and the turn/char caps.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readRunContext } = require("../lib/run-context");

function tmpFile(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "run-context-"));
  const file = path.join(dir, "transcript.jsonl");
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

test("claude transcript: keeps user/assistant text, skips meta and tool-only turns", () => {
  const file = tmpFile([
    {
      type: "user",
      isMeta: true,
      message: { content: "meta injected" },
      timestamp: "2026-01-01T00:00:00Z",
    },
    { type: "user", message: { content: "hello there" }, timestamp: "2026-01-01T00:00:01Z" },
    {
      type: "assistant",
      message: { content: [{ type: "text", text: "hi!" }] },
      timestamp: "2026-01-01T00:00:02Z",
    },
    {
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "t1", name: "Bash" }] },
      timestamp: "2026-01-01T00:00:03Z",
    },
    {
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "t1" }] },
      timestamp: "2026-01-01T00:00:04Z",
    },
  ]);
  const out = readRunContext({ provider: "claude", transcript_path: file });
  assert.equal(out.truncated, false);
  assert.deepEqual(out.items, [
    { role: "user", text: "hello there", ts: "2026-01-01T00:00:01Z" },
    { role: "assistant", text: "hi!", ts: "2026-01-01T00:00:02Z" },
  ]);
});

test("codex rollout: skips AGENTS.md injections, collapses event/response duplicates", () => {
  const file = tmpFile([
    {
      type: "response_item",
      timestamp: "2026-01-01T00:00:00Z",
      payload: {
        type: "message",
        role: "user",
        internal_chat_message_metadata_passthrough: { content_item_kinds: ["environment_context"] },
        content: [{ type: "input_text", text: "<environment>…</environment>" }],
      },
    },
    {
      type: "response_item",
      timestamp: "2026-01-01T00:00:01Z",
      payload: {
        type: "message",
        role: "user",
        internal_chat_message_metadata_passthrough: { content_item_kinds: ["user.text"] },
        content: [{ type: "input_text", text: "fix the bug" }],
      },
    },
    {
      type: "event_msg",
      timestamp: "2026-01-01T00:00:02Z",
      payload: { type: "agent_message", message: [{ type: "output_text", text: "done" }] },
    },
    {
      type: "response_item",
      timestamp: "2026-01-01T00:00:03Z",
      payload: {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: "done" }],
      },
    },
  ]);
  const out = readRunContext({ provider: "codex", transcript_path: file });
  assert.deepEqual(out.items, [
    { role: "user", text: "fix the bug", ts: "2026-01-01T00:00:01Z" },
    { role: "assistant", text: "done", ts: "2026-01-01T00:00:02Z" },
  ]);
});

test("agy sessions return an empty history", () => {
  assert.deepEqual(readRunContext({ provider: "agy", transcript_path: "/nope" }), {
    items: [],
    truncated: false,
  });
});

test("missing transcript or blank session yields empty result", () => {
  assert.deepEqual(readRunContext(null), { items: [], truncated: false });
  assert.deepEqual(readRunContext({ provider: "claude", transcript_path: null }), {
    items: [],
    truncated: false,
  });
  assert.deepEqual(
    readRunContext({ provider: "claude", transcript_path: "/does/not/exist.jsonl" }),
    { items: [], truncated: false }
  );
});

test("caps messages to MAX_TURNS=40 and flags truncation", () => {
  const lines = [];
  for (let i = 0; i < 50; i++) {
    lines.push({
      type: "user",
      message: { content: `msg ${i}` },
      timestamp: `2026-01-01T00:${String(i % 60).padStart(2, "0")}:00Z`,
    });
  }
  const file = tmpFile(lines);
  const out = readRunContext({ provider: "claude", transcript_path: file });
  assert.equal(out.truncated, true);
  assert.equal(out.items.length, 40);
  assert.equal(out.items[0].text, "msg 10");
  assert.equal(out.items[39].text, "msg 49");
});

test("long messages are clipped with an ellipsis", () => {
  const long = "x".repeat(5000);
  const file = tmpFile([{ type: "user", message: { content: long } }]);
  const out = readRunContext({ provider: "claude", transcript_path: file });
  assert.equal(out.items[0].text.length, 4001);
  assert.ok(out.items[0].text.endsWith("…"));
});
