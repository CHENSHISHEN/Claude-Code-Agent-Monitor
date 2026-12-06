/**
 * @file Fills token usage for Antigravity sessions from the `magpie sessions
 * --json` of the gateway those sessions ran through: a remote source's login
 * user (read over ssh by lib/remote-sync.js) or this machine's own binary.
 * Antigravity's summary store has no token counts; magpie keeps them per
 * session and model. Sessions are matched by id, and only rows the caller owns
 * are written, so nothing outside those Antigravity sessions changes.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const fs = require("node:fs");
const { execFile } = require("node:child_process");

// Left to itself the command lists its newest 20 sessions, which silently
// drops the usage of every older one.
const MAGPIE_SESSIONS_ARGS = ["sessions", "--json", "--limit", "5000"];
const MAGPIE_TIMEOUT_MS = 60_000;
const MAGPIE_MAX_BYTES = 16 * 1024 * 1024;
const MACOS_APP_BIN = "/Applications/magpie.app/Contents/MacOS/magpie";

/** The magpie binary of this machine: DASHBOARD_MAGPIE_BIN, else the macOS app's. */
function findLocalMagpieBin() {
  const configured = process.env.DASHBOARD_MAGPIE_BIN?.trim();
  if (configured) return configured;
  return process.platform === "darwin" && fs.existsSync(MACOS_APP_BIN) ? MACOS_APP_BIN : null;
}

/** `magpie sessions --json` on this machine, as the text it printed. */
function readLocalMagpieSessions(bin) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      MAGPIE_SESSIONS_ARGS,
      { timeout: MAGPIE_TIMEOUT_MS, maxBuffer: MAGPIE_MAX_BYTES, encoding: "utf8" },
      (error, stdout) => {
        if (error) {
          reject(
            new Error(
              `magpie failed (exit ${error.code ?? "?"}): ${(error.stderr || error.message).trim().slice(0, 500)}`
            )
          );
          return;
        }
        resolve(stdout);
      }
    );
  });
}

/**
 * Stamp this machine's magpie usage onto the Antigravity sessions it owns.
 *
 * @param {object} dbModule require("../db") (or an isolated equivalent)
 * @param {{bin:string, run?:(bin:string)=>Promise<string>}} options
 *   `run` replaces the command, for tests.
 * @returns {Promise<{sessions:number}>} how many sessions received usage
 */
async function syncLocalMagpieUsage(dbModule, { bin, run = readLocalMagpieSessions }) {
  const json = await run(bin);
  return syncMagpieUsage(dbModule, { json, isOwned: (row) => row.source === "local" });
}

/** Finite non-negative number, or 0. */
function count(value) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/**
 * Write magpie's usage for every Antigravity session the caller owns.
 *
 * @param {object} dbModule require("../db") (or an isolated equivalent)
 * @param {{json:string, isOwned:(row:object)=>boolean}} options
 *   `json` is the command's stdout; `isOwned` decides whether a session row
 *   belongs to the source being synced.
 * @returns {{sessions:number}} how many sessions received usage
 */
function syncMagpieUsage(dbModule, { json, isOwned }) {
  let entries;
  try {
    entries = JSON.parse(json);
  } catch {
    throw new Error("magpie returned invalid JSON");
  }
  if (!Array.isArray(entries)) throw new Error("magpie returned an unexpected session list");

  const { db, stmts } = dbModule;
  const writes = [];
  for (const entry of entries) {
    if (!entry || entry.agent !== "agy" || typeof entry.id !== "string") continue;
    const session = stmts.getSession.get(entry.id);
    if (!session || session.provider !== "agy" || !isOwned(session)) continue;
    const models = Array.isArray(entry.models)
      ? entry.models.filter((item) => item && typeof item.model === "string" && item.model.trim())
      : [];
    // A session magpie priced per model gets one row per model. One it only
    // totalled (an unpriced model) lands under a single "unknown" model — as
    // long as it used anything at all.
    const rows = models.length
      ? models.map((item) => [
          item.model.trim(),
          item.input,
          item.output,
          item.cache_read,
          item.cache_write,
        ])
      : [["unknown", entry.input, entry.output, entry.cache_read, entry.cache_write]];
    if (!models.length && !rows[0].slice(1).some((value) => count(value) > 0)) continue;
    writes.push([session.id, rows]);
  }

  db.exec("BEGIN");
  try {
    for (const [sessionId, rows] of writes) {
      for (const [model, input, output, cacheRead, cacheWrite] of rows) {
        stmts.replaceTokenUsage.run(
          sessionId,
          model,
          "standard",
          "global",
          "standard",
          count(input),
          count(output),
          count(cacheRead),
          count(cacheWrite),
          0,
          0,
          0,
          0
        );
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { sessions: writes.length };
}

module.exports = {
  MAGPIE_SESSIONS_ARGS,
  findLocalMagpieBin,
  syncMagpieUsage,
  syncLocalMagpieUsage,
};
