/**
 * @file agy-run.test.js
 * @description Unit tests for the Antigravity (agy) run spawner: plain stdout
 * lines wrapped as synthetic assistant envelopes, follow-up stdin lines for
 * interactive sessions, kill/exit lifecycle, and list ordering. Uses a fake
 * child (PassThrough streams + EventEmitter) so the real `agy` binary is
 * never invoked.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { describe, it, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");

const agyRuns = require("../lib/agy-run-spawner");

function makeFakeChild() {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.stdin = new PassThrough();
  child.killed = false;
  child.kill = function (sig) {
    this.killed = true;
    setImmediate(() => this.emit("exit", sig === "SIGTERM" ? 143 : 0, sig || null));
  };
  return child;
}

describe("agy-run-spawner unit", () => {
  beforeEach(() => {
    agyRuns.__reset();
  });

  it("wraps stdout lines as synthetic assistant text envelopes", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake, mode: "conversation" });
    fake.stdout.write("first line\nsecond line\n");
    await new Promise((r) => setImmediate(r));
    const live = agyRuns.getRun(handle.id, { includeEnvelopes: true });
    assert.equal(live.status, "running");
    assert.equal(live.envelopeCount, 2);
    assert.equal(live.envelopes[0].type, "assistant");
    assert.equal(live.envelopes[0].message.content[0].text, "first line");
    assert.equal(live.envelopes[1].message.content[0].text, "second line");
  });

  it("flushes a trailing partial line on exit", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake });
    fake.stdout.write("complete\npartial-without-newline");
    await new Promise((r) => setImmediate(r));
    fake.emit("exit", 0, null);
    await new Promise((r) => setImmediate(r));
    const live = agyRuns.getRun(handle.id, { includeEnvelopes: true });
    assert.equal(live.status, "completed");
    assert.equal(live.envelopes.at(-1).message.content[0].text, "partial-without-newline");
  });

  it("sendInput writes a plain newline-terminated line to stdin", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake, mode: "conversation" });
    fake.stdout.write("ready\n");
    await new Promise((r) => setImmediate(r));
    const chunks = [];
    fake.stdin.on("data", (c) => chunks.push(c.toString()));
    const { messageId } = agyRuns.sendInput(handle.id, "follow-up");
    await new Promise((r) => setImmediate(r));
    assert.ok(messageId);
    assert.equal(chunks.join(""), "follow-up\n");
  });

  it("sendInput rejects on headless handles", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake, mode: "headless" });
    fake.stdout.write("out\n");
    await new Promise((r) => setImmediate(r));
    assert.throws(() => agyRuns.sendInput(handle.id, "x"), /only conversation mode/);
  });

  it("kill marks handle as killed", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake });
    agyRuns.killRun(handle.id);
    await new Promise((r) => setImmediate(r));
    const live = agyRuns.getRun(handle.id);
    assert.equal(live.status, "killed");
  });

  it("exit with non-zero code marks error and captures stderr tail", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake });
    fake.stderr.write("agy exploded\n");
    fake.emit("exit", 1, null);
    await new Promise((r) => setImmediate(r));
    const live = agyRuns.getRun(handle.id);
    assert.equal(live.status, "error");
    assert.equal(live.exitCode, 1);
    assert.match(live.stderrTail, /agy exploded/);
  });

  it("caps in-memory envelopes at the handle limit", async () => {
    const fake = makeFakeChild();
    const handle = agyRuns.__injectChildForTest({ child: fake });
    for (let i = 0; i < 510; i++) fake.stdout.write(`line-${i}\n`);
    await new Promise((r) => setImmediate(r));
    const live = agyRuns.getRun(handle.id, { includeEnvelopes: true });
    assert.equal(live.envelopeCount, 510);
    assert.equal(live.envelopes.length, 500);
    assert.equal(live.envelopes[0].message.content[0].text, "line-10");
  });

  it("listRuns returns handles sorted newest first", async () => {
    const a = agyRuns.__injectChildForTest({ child: makeFakeChild() });
    await new Promise((r) => setTimeout(r, 5));
    const b = agyRuns.__injectChildForTest({ child: makeFakeChild() });
    const list = agyRuns.listRuns();
    assert.equal(list[0].id, b.id);
    assert.equal(list[1].id, a.id);
    assert.equal(list[0].provider, "agy");
  });
});
