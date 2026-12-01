/**
 * @file Verifies Codex rollout transcript parsing for human turns, persisted
 * images, custom exec tool calls, paired outputs, and backward pagination.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { after, describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-codex-transcript-"));
process.env.DASHBOARD_DB_PATH = path.join(TMP, "dashboard.db");

const { db } = require("../db");
const { readCodexTranscript } = require("../routes/sessions");
const ROLLOUT = path.join(TMP, "rollout.jsonl");

function record(type, payload) {
  return { timestamp: "2026-08-01T12:00:00.000Z", type, payload };
}

after(() => {
  db.close();
  fs.rmSync(TMP, { recursive: true, force: true });
});

describe("Codex transcript reader", () => {
  it("carries only recorded policy enums across transcript pagination and clears replaced context", async () => {
    const records = [
      record("response_item", {
        type: "function_call",
        name: "Read",
        call_id: "before",
        arguments: "{}",
      }),
      record("turn_context", {
        sandbox_policy: {
          type: "workspace-write",
          writable_roots: ["private-fixture"],
          env: { TOKEN: "private-fixture" },
        },
        approval_policy: "on-request",
        cwd: "private-fixture",
        secrets: "private-fixture",
      }),
      record("response_item", {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: "Inspecting" }],
      }),
      record("response_item", {
        type: "function_call",
        name: "Read",
        call_id: "one",
        arguments: "{}",
      }),
      record("response_item", { type: "function_call_output", call_id: "one", output: "done" }),
      record("turn_context", { sandbox_policy: { type: "read-only" }, approval_policy: "never" }),
      record("response_item", {
        type: "function_call",
        name: "Read",
        call_id: "two",
        arguments: "{}",
      }),
      record("turn_context", {
        sandbox_policy: { type: "private-fixture" },
        approval_policy: "private-fixture",
      }),
      record("response_item", {
        type: "function_call",
        name: "Read",
        call_id: "three",
        arguments: "{}",
      }),
    ];
    fs.writeFileSync(ROLLOUT, records.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
    const options = { limit: 20, afterLine: null, beforeLine: null, offset: 0 };
    const all = await readCodexTranscript(ROLLOUT, options);
    const first = { sandbox_policy: "workspace-write", approval_policy: "on-request" };
    const second = { sandbox_policy: "read-only", approval_policy: "never" };
    assert.equal(all.total, 6, "context declarations are not additional conversation messages");
    assert.deepEqual(
      all.messages.map((message) => message.harness_context),
      [undefined, first, first, first, second, undefined]
    );
    assert.ok(!JSON.stringify(all).includes("private-fixture"));
    const after = await readCodexTranscript(ROLLOUT, { ...options, afterLine: 3, limit: 2 });
    assert.deepEqual(
      after.messages.map((message) => message.harness_context),
      [first, first]
    );
    const before = await readCodexTranscript(ROLLOUT, { ...options, beforeLine: 6, limit: 2 });
    assert.deepEqual(
      before.messages.map((message) => message.harness_context),
      [first, first]
    );
    const offset = await readCodexTranscript(ROLLOUT, { ...options, offset: 4, limit: 1 });
    assert.deepEqual(offset.messages[0].harness_context, second);
    const tail = await readCodexTranscript(ROLLOUT, { ...options, limit: 2 });
    assert.deepEqual(
      tail.messages.map((message) => message.harness_context),
      [second, undefined]
    );
  });

  it("does not reuse policy declarations after turn boundaries or fill missing fields from an older turn", async () => {
    const declaration = () =>
      record("turn_context", { sandbox_policy: "read-only", approval_policy: "never" });
    const call = (id) =>
      record("response_item", {
        type: "function_call",
        name: "Read",
        call_id: id,
        arguments: "{}",
      });
    const records = [
      declaration(),
      record("event_msg", { type: "user_message", message: "First turn" }),
      record("event_msg", { type: "task_started" }),
      call("first"),
      record("event_msg", { type: "task_complete" }),
      record("event_msg", { type: "task_started" }),
      call("no-record"),
      declaration(),
      call("before-prompt"),
      record("event_msg", { type: "user_message", message: "Next turn" }),
      call("after-prompt"),
      declaration(),
      call("before-abort"),
      record("event_msg", { type: "turn_aborted" }),
      call("after-abort"),
      declaration(),
      call("before-start"),
      record("event_msg", { type: "task_started" }),
      call("after-start"),
      declaration(),
      record("turn_context", { approval_policy: "on-request" }),
      call("partial"),
      record("turn_context", null),
      call("missing"),
    ];
    fs.writeFileSync(ROLLOUT, records.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
    const options = { limit: 20, afterLine: null, beforeLine: null, offset: 0 };
    const result = await readCodexTranscript(ROLLOUT, options);
    const policy = { sandbox_policy: "read-only", approval_policy: "never" };
    assert.deepEqual(
      result.messages
        .filter((message) => message.sender === "assistant")
        .map((message) => message.harness_context),
      [
        policy,
        undefined,
        policy,
        undefined,
        policy,
        undefined,
        policy,
        undefined,
        { approval_policy: "on-request" },
        undefined,
      ]
    );
    assert.ok(
      result.messages
        .filter((message) => message.sender === "user")
        .every((message) => !message.harness_context)
    );
    fs.writeFileSync(ROLLOUT, JSON.stringify(call("different-read")) + "\n");
    const withoutContext = await readCodexTranscript(ROLLOUT, options);
    assert.equal(withoutContext.messages[0].harness_context, undefined);
  });

  it("shows human turns and custom exec calls instead of a wait-only stream", async () => {
    const records = [
      record("session_meta", { id: "019fbb99-bd87-7c80-afec-ee65e2ebbe1c" }),
      record("response_item", {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: "Investigate the title sync" }],
      }),
      record("event_msg", { type: "user_message", message: "Investigate the title sync" }),
      record("response_item", {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: "I am tracing the session index." }],
      }),
      record("response_item", {
        type: "custom_tool_call",
        name: "exec",
        call_id: "exec-1",
        input: 'const result = await tools.exec_command({ cmd: "rg session_index" });',
      }),
      record("response_item", {
        type: "custom_tool_call_output",
        call_id: "exec-1",
        output: [{ type: "input_text", text: "session_index.jsonl found" }],
      }),
      record("response_item", {
        type: "function_call",
        name: "wait",
        call_id: "wait-1",
        arguments: '{"cell_id":"123"}',
      }),
      record("response_item", {
        type: "function_call_output",
        call_id: "wait-1",
        output: "completed",
      }),
      record("event_msg", { type: "user_message", message: "Now show the result." }),
    ];
    fs.writeFileSync(ROLLOUT, records.map((entry) => JSON.stringify(entry)).join("\n") + "\n");

    const all = await readCodexTranscript(ROLLOUT, {
      limit: 20,
      afterLine: null,
      beforeLine: null,
      offset: 0,
    });
    assert.equal(all.messages.length, 7, "response/event user copies are deduplicated");
    assert.deepEqual(
      all.messages
        .filter((message) => message.sender === "user")
        .map((message) => message.content[0].text),
      ["Investigate the title sync", "Now show the result."]
    );
    const toolNames = all.messages
      .flatMap((message) => message.content)
      .filter((content) => content.type === "tool_use")
      .map((content) => content.name);
    assert.deepEqual(toolNames, ["exec", "wait"]);
    const execCall = all.messages
      .flatMap((message) => message.content)
      .find((content) => content.type === "tool_use" && content.name === "exec");
    assert.match(execCall.input.code, /session_index/);
    const execResult = all.messages
      .flatMap((message) => message.content)
      .find((content) => content.type === "tool_result" && content.id === "exec-1");
    assert.equal(execResult.output, "session_index.jsonl found");

    // A response item can flush before the matching user_message event. When
    // the client asks for records after that response line, the event must not
    // re-append the same human turn as a live duplicate.
    const afterResponse = await readCodexTranscript(ROLLOUT, {
      limit: 20,
      afterLine: 2,
      beforeLine: null,
      offset: 0,
    });
    assert.deepEqual(
      afterResponse.messages
        .filter((message) => message.sender === "user")
        .map((message) => message.content[0].text),
      ["Now show the result."]
    );

    const latest = await readCodexTranscript(ROLLOUT, {
      limit: 2,
      afterLine: null,
      beforeLine: null,
      offset: 0,
    });
    assert.equal(latest.has_more, true);
    const older = await readCodexTranscript(ROLLOUT, {
      limit: 2,
      afterLine: null,
      beforeLine: latest.first_line,
      offset: 0,
    });
    assert.deepEqual(
      older.messages.map((message) => message.content[0].type),
      ["tool_result", "tool_use"]
    );
    assert.equal(older.messages[1].content[0].name, "wait");
  });

  it("keeps genuine Codex turns and exposes structured MCP calls and successful skill reads outside the tail page", async () => {
    const user = (kind, text, turnId) =>
      record("response_item", {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text }],
        internal_chat_message_metadata_passthrough: { content_item_kinds: [kind], turn_id: turnId },
      });
    const completed = (item) =>
      record("event_msg", { type: "item_completed", turn_id: "first", item });
    const records = [
      user("agents_md.instructions", "Injected instruction", "first"),
      user("user.text", "First question", "first"),
      completed({
        id: "mcp-1",
        type: "McpToolCall",
        status: "completed",
        server: "files__local",
        tool: "read",
        arguments: { token: "private-fixture" },
      }),
      completed({
        id: "skill-1",
        type: "CommandExecution",
        status: "completed",
        exit_code: 0,
        parsed_cmd: [{ type: "read", path: "/tmp/skills/demo/SKILL.md" }],
      }),
      completed({
        id: "skill-2",
        type: "CommandExecution",
        status: "failed",
        exit_code: 1,
        parsed_cmd: [{ type: "read", path: "/tmp/skills/missing/SKILL.md" }],
      }),
      completed({
        id: "compound-reads",
        type: "CommandExecution",
        status: "completed",
        exit_code: 0,
        parsed_cmd: [{ type: "unknown" }],
        command: [
          "/bin/zsh",
          "-lc",
          "cat /tmp/skills/{first,second,missing}/SKILL.md | head -80; rg /tmp/skills/not-read/SKILL.md",
        ],
        aggregated_output:
          "---\nname: first\n---\n---\nname: second\n---\ncat: /tmp/skills/missing/SKILL.md: No such file or directory",
      }),
      user("multi_agent.subagent_notification", "Background report", "first"),
      user("generic.turn_aborted", "Cancellation", "first"),
      user("user.text", "Second question", "second"),
    ];
    fs.writeFileSync(ROLLOUT, records.map((item) => JSON.stringify(item)).join("\n") + "\n");
    const result = await readCodexTranscript(ROLLOUT, {
      limit: 1,
      afterLine: null,
      beforeLine: null,
      offset: 0,
      harness: true,
    });
    assert.equal(result.total, 2);
    assert.equal(result.messages[0].harness_turn_id, "second");
    assert.deepEqual(
      result.harness_messages
        .filter((item) => item.sender === "user")
        .map((item) => item.harness_turn_id),
      ["first", "second"]
    );
    const observed = result.harness_messages
      .flatMap((item) => item.content)
      .filter((item) => item.type === "tool_use");
    assert.equal(observed.length, 4);
    assert.deepEqual(observed[0].harness_mcp, { server: "files__local", method: "read" });
    assert.equal(observed[1].harness_evidence, "skill-read");
    assert.equal(observed[1].input.skill, "demo");
    assert.deepEqual(
      observed.slice(1).map((block) => block.input.skill),
      ["demo", "first", "second"]
    );
    assert.ok(!JSON.stringify(result).includes("private-fixture"));
  });

  it("renders a persisted image once and drops its duplicate durable user event", async () => {
    const image =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mNk+M/wHwAF/gL+4JQhWQAAAABJRU5ErkJggg==";
    const caption = "The contrast on this card is too low.";
    const records = [
      record("response_item", {
        type: "message",
        role: "user",
        content: [
          { type: "input_text", text: '<image name="card" path="/tmp/card.png">' },
          { type: "input_image", image_url: image, detail: "high" },
          { type: "input_text", text: "</image>" },
          { type: "input_text", text: caption },
        ],
      }),
      record("event_msg", { type: "user_message", message: caption }),
    ];
    fs.writeFileSync(ROLLOUT, records.map((entry) => JSON.stringify(entry)).join("\n") + "\n");

    const result = await readCodexTranscript(ROLLOUT, {
      limit: 20,
      afterLine: null,
      beforeLine: null,
      offset: 0,
    });
    const humanTurns = result.messages.filter((message) => message.sender === "user");
    assert.equal(humanTurns.length, 1, "the response/event pair is one real human turn");
    assert.equal(humanTurns[0].content.find((content) => content.type === "text").text, caption);
    const imageBlock = humanTurns[0].content.find((content) => content.type === "image");
    assert.ok(imageBlock?.src?.startsWith("data:image/png;base64,"));
    assert.ok(
      !humanTurns[0].content.some(
        (content) => content.type === "text" && /<image|\/tmp\/card/.test(content.text || "")
      ),
      "the transcript never exposes the CLI's raw image path wrapper"
    );
  });
});
