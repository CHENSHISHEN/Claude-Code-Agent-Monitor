/**
 * @file agy-run-spawner.js
 * @description Spawns the local Antigravity (`agy`) CLI for the Run Agent
 * page, mirroring the claude run-spawner's handle lifecycle, WebSocket
 * broadcasts, and persistence. The agy CLI has no Claude-style stream-json
 * envelopes, so stdout lines are wrapped into synthetic `assistant` envelopes
 * (text blocks) that the existing Run chat view already renders; follow-up
 * turns are plain stdin lines against the interactive session (`-i`).
 * Modes: "headless" runs `-p` once and closes stdin; "conversation" keeps
 * stdin open for POST /:id/message follow-ups.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

// cross-spawn for the same Windows-shim safety as the claude spawner.
const spawn = require("cross-spawn");
const { randomUUID } = require("node:crypto");
const { broadcast } = require("../websocket");

// Persistence is best-effort and optional — load lazily so unit tests that
// don't bring up the full db can still exercise the spawner.
let dashboardRuns = null;
try {
  dashboardRuns = require("./dashboard-runs");
} catch {
  /* db-less environment, skip persistence */
}
function recordRun(handle) {
  if (dashboardRuns) dashboardRuns.recordRun(handle);
}
function patchRun(args) {
  if (dashboardRuns) dashboardRuns.patchRun(args);
}

const REAP_AFTER_MS = 5 * 60 * 1000;
const STDOUT_TAIL_BYTES = 4 * 1024;
const STDERR_TAIL_BYTES = 4 * 1024;
const MAX_ENVELOPES_PER_HANDLE = 500;
const EFFORT_LEVELS = new Set(["low", "medium", "high", "xhigh", "max"]);

const handles = new Map();
const reapers = new Map();

function liveCount() {
  let n = 0;
  for (const h of handles.values()) {
    if (h.status === "spawning" || h.status === "running") n++;
  }
  return n;
}

function tail(s, n) {
  if (typeof s !== "string") return "";
  if (s.length <= n) return s;
  return s.slice(s.length - n);
}

/**
 * Build argv for the `agy` invocation.
 *   - HEADLESS: `-p "<prompt>"` runs one turn and exits.
 *   - CONVERSATION: `-i "<prompt>"` starts interactive with the initial
 *     prompt; follow-up turns arrive as plain stdin lines.
 * Permission modes map onto agy's `--mode` / permission flags.
 */
function buildArgv({ prompt, mode, model, permissionMode, resumeSessionId, effort }) {
  const argv = [];
  if (mode === "headless") {
    argv.push("-p", prompt);
  } else if (prompt.trim()) {
    argv.push("-i", prompt);
  }
  if (permissionMode === "acceptEdits") argv.push("--mode", "accept-edits");
  else if (permissionMode === "plan") argv.push("--mode", "plan");
  else if (permissionMode === "bypassPermissions") argv.push("--dangerously-skip-permissions");
  if (model) argv.push("--model", model);
  if (effort && EFFORT_LEVELS.has(effort)) argv.push("--effort", effort);
  if (resumeSessionId) argv.push("--conversation", resumeSessionId);
  return argv;
}

/** Strip dashboard-internal env so the child keeps only the user's context. */
function cleanSpawnEnv() {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST;
  return env;
}

/**
 * Wrap one stdout line as a synthetic Claude-style `assistant` envelope so
 * the Run chat view renders agy's plain-text output without new UI code.
 */
function textEnvelope(text) {
  return { type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } };
}

function attachStreamHandlers(handle) {
  let lineBuffer = "";
  const emitLine = (line) => {
    if (!line) return;
    if (handle.status === "spawning") {
      handle.status = "running";
      broadcast("run_status", { id: handle.id, status: "running", at: Date.now() });
      patchRun({ id: handle.id, status: "running" });
    }
    const envelope = textEnvelope(line);
    handle.envelopeCount += 1;
    handle.envelopes.push(envelope);
    if (handle.envelopes.length > MAX_ENVELOPES_PER_HANDLE) {
      handle.envelopes.splice(0, handle.envelopes.length - MAX_ENVELOPES_PER_HANDLE);
    }
    broadcast("run_stream", { id: handle.id, envelope });
  };

  handle.child.stdout.on("data", (chunk) => {
    const s = chunk.toString("utf8");
    handle.stdoutBuffer = tail(handle.stdoutBuffer + s, STDOUT_TAIL_BYTES);
    lineBuffer += s;
    let idx;
    while ((idx = lineBuffer.indexOf("\n")) !== -1) {
      emitLine(lineBuffer.slice(0, idx).replace(/\r$/, ""));
      lineBuffer = lineBuffer.slice(idx + 1);
    }
  });
  handle.child.stderr.on("data", (chunk) => {
    handle.stderrBuffer = tail(handle.stderrBuffer + chunk.toString("utf8"), STDERR_TAIL_BYTES);
  });
  handle.child.on("error", (err) => {
    handle.status = "error";
    handle.error = err.message;
    handle.endedAt = Date.now();
    broadcast("run_status", {
      id: handle.id,
      status: "error",
      error: err.message,
      at: handle.endedAt,
    });
    patchRun({ id: handle.id, status: "error", endedAt: handle.endedAt });
    scheduleReap(handle.id);
  });
  handle.child.on("exit", (code, signal) => {
    emitLine(lineBuffer);
    lineBuffer = "";
    if (handle.status === "killed") {
      // already broadcast + patched in killRun
    } else {
      handle.status = code === 0 ? "completed" : "error";
      handle.exitCode = code;
      handle.signal = signal;
      handle.endedAt = Date.now();
      broadcast("run_status", {
        id: handle.id,
        status: handle.status,
        exitCode: code,
        sessionId: handle.sessionId || null,
        at: handle.endedAt,
      });
      patchRun({
        id: handle.id,
        status: handle.status,
        exitCode: code,
        sessionId: handle.sessionId || null,
        endedAt: handle.endedAt,
      });
    }
    scheduleReap(handle.id);
  });
}

function scheduleReap(id) {
  const existing = reapers.get(id);
  if (existing) clearTimeout(existing);
  const t = setTimeout(() => {
    handles.delete(id);
    reapers.delete(id);
  }, REAP_AFTER_MS);
  if (typeof t.unref === "function") t.unref();
  reapers.set(id, t);
}

/**
 * Spawn an `agy` run. Same contract as the claude spawner's spawnRun.
 * @param {object} args
 * @param {string} args.prompt
 * @param {"headless"|"conversation"} args.mode
 * @param {string} [args.cwd]
 * @param {string} [args.model]
 * @param {string} [args.permissionMode]
 * @param {string} [args.resumeSessionId]
 * @param {string} [args.effort]
 * @returns handle
 */
function spawnRun(args) {
  const { prompt, mode, cwd, model, permissionMode, resumeSessionId, effort } = args || {};
  if (
    typeof prompt !== "string" ||
    (!prompt.trim() && !(mode === "conversation" && resumeSessionId))
  ) {
    const err = new Error("prompt is required");
    err.code = "EBADPROMPT";
    throw err;
  }
  if (mode !== "headless" && mode !== "conversation") {
    const err = new Error('mode must be "headless" or "conversation"');
    err.code = "EBADMODE";
    throw err;
  }

  const id = randomUUID();
  const argv = buildArgv({ prompt, mode, model, permissionMode, resumeSessionId, effort });
  const child = spawn("agy", argv, {
    env: cleanSpawnEnv(),
    cwd: cwd || process.cwd(),
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  const handle = {
    id,
    provider: "agy",
    pid: child.pid || null,
    mode,
    cwd: cwd || process.cwd(),
    model: model || null,
    permissionMode: permissionMode || "acceptEdits",
    effort: effort || null,
    prompt,
    argv,
    resumeSessionId: resumeSessionId || null,
    status: "spawning",
    startedAt: Date.now(),
    endedAt: null,
    exitCode: null,
    signal: null,
    error: null,
    sessionId: resumeSessionId || null,
    envelopeCount: 0,
    envelopes: [],
    stdoutBuffer: "",
    stderrBuffer: "",
    child,
  };
  handles.set(id, handle);
  recordRun(handle);
  attachStreamHandlers(handle);

  if (mode === "headless") {
    try {
      child.stdin.end();
    } catch {
      /* ignore */
    }
  }
  // Conversation: the initial prompt already rides in argv (`-i`); stdin stays
  // open for follow-up lines via POST /:id/message.

  broadcast("run_status", { id, status: "spawning", at: handle.startedAt });
  return handle;
}

/** Send a follow-up line into a running interactive session. */
function sendInput(id, text) {
  const handle = handles.get(id);
  if (!handle) {
    const err = new Error("run not found");
    err.code = "ENOTFOUND";
    throw err;
  }
  if (handle.mode !== "conversation") {
    const err = new Error("only conversation mode accepts follow-up input");
    err.code = "EWRONGMODE";
    throw err;
  }
  if (handle.status !== "running" && handle.status !== "spawning") {
    const err = new Error(`run is ${handle.status}`);
    err.code = "ENOTRUNNING";
    throw err;
  }
  if (typeof text !== "string" || !text) {
    const err = new Error("text is required");
    err.code = "EBADINPUT";
    throw err;
  }
  if (!handle.child || !handle.child.stdin || !handle.child.stdin.writable) {
    const err = new Error("stdin is not writable");
    err.code = "ESTDINCLOSED";
    throw err;
  }
  const messageId = randomUUID();
  handle.child.stdin.write(`${text}\n`);
  broadcast("run_input_ack", { id, messageId, at: Date.now() });
  return { messageId };
}

function killRun(id) {
  const handle = handles.get(id);
  if (!handle) return false;
  if (handle.status === "completed" || handle.status === "error" || handle.status === "killed") {
    return true;
  }
  if (handle.child && !handle.child.killed) {
    try {
      handle.child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      const h = handles.get(id);
      if (h && h.child && !h.child.killed) {
        try {
          h.child.kill("SIGKILL");
        } catch {
          /* ignore */
        }
      }
    }, 5000).unref?.();
  }
  handle.status = "killed";
  handle.endedAt = Date.now();
  broadcast("run_status", { id, status: "killed", at: handle.endedAt });
  patchRun({ id, status: "killed", endedAt: handle.endedAt });
  scheduleReap(id);
  return true;
}

function publicHandle(handle, opts = {}) {
  if (!handle) return null;
  const out = {
    id: handle.id,
    provider: handle.provider,
    pid: handle.pid,
    mode: handle.mode,
    cwd: handle.cwd,
    model: handle.model,
    permissionMode: handle.permissionMode,
    effort: handle.effort || null,
    prompt: handle.prompt,
    argv: handle.argv,
    resumeSessionId: handle.resumeSessionId || null,
    status: handle.status,
    startedAt: handle.startedAt,
    endedAt: handle.endedAt,
    exitCode: handle.exitCode,
    signal: handle.signal,
    error: handle.error,
    sessionId: handle.sessionId,
    envelopeCount: handle.envelopeCount,
    stdoutTail: handle.stdoutBuffer,
    stderrTail: handle.stderrBuffer,
  };
  if (opts.includeEnvelopes) {
    out.envelopes = handle.envelopes.slice();
  }
  return out;
}

function getRun(id, opts = {}) {
  return publicHandle(handles.get(id), opts);
}

function listRuns() {
  return Array.from(handles.values())
    .sort((a, b) => b.startedAt - a.startedAt)
    .map(publicHandle);
}

// Test seam: inject a fake child (e.g. PassThrough streams) without invoking
// the real `agy` binary. Returns the handle.
function __injectChildForTest({ child, mode = "conversation", prompt = "test" }) {
  const id = randomUUID();
  const handle = {
    id,
    provider: "agy",
    pid: 0,
    mode,
    cwd: process.cwd(),
    model: null,
    permissionMode: "acceptEdits",
    effort: null,
    prompt,
    argv: mode === "headless" ? ["-p", prompt] : ["-i", prompt],
    resumeSessionId: null,
    status: "spawning",
    startedAt: Date.now(),
    endedAt: null,
    exitCode: null,
    signal: null,
    error: null,
    sessionId: null,
    envelopeCount: 0,
    envelopes: [],
    stdoutBuffer: "",
    stderrBuffer: "",
    child,
  };
  handles.set(id, handle);
  attachStreamHandlers(handle);
  return handle;
}

function __reset() {
  for (const t of reapers.values()) clearTimeout(t);
  reapers.clear();
  handles.clear();
}

module.exports = {
  spawnRun,
  sendInput,
  killRun,
  getRun,
  listRuns,
  liveCount,
  __injectChildForTest,
  __reset,
};
