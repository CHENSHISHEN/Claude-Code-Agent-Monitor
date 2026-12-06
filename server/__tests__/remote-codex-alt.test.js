/**
 * @file Tests for a remote source's second Codex home (`remote_codex_home_alt`):
 * input validation, route round-trips, how `syncSource` folds that home's
 * import into the source's Codex result, and that clearing the home drops its
 * mirror. The SSH transfer is replaced by an injected importer.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

// Isolate the DB and the data dir, and disable background pollers, before
// loading the server.
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "dashboard-codex-alt-test-"));
process.env.DASHBOARD_DB_PATH = path.join(TEMP_DIR, "dashboard.db");
process.env.DASHBOARD_DATA_DIR = TEMP_DIR;
process.env.DASHBOARD_CODEX_HOME = path.join(TEMP_DIR, "codex");
process.env.DASHBOARD_REMOTE_SYNC_MS = "0";
process.env.DASHBOARD_LIVENESS_PROBE = "0";

const { createApp, startServer } = require("../index");
const { db, stmts } = require("../db");
const remoteSync = require("../lib/remote-sync");

const ALT_HOME = "/home/other/.codex";
let server;
let BASE;

function fetchJson(urlPath, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, BASE);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: options.method || "GET",
        headers: { "Content-Type": "application/json" },
      },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
      }
    );
    req.on("error", reject);
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
}

const post = (p, body) => fetchJson(p, { method: "POST", body });
const patch = (p, body) => fetchJson(p, { method: "PATCH", body });

/** A successful import's counters, with `tagged` sessions tagged to the source. */
function counters(tagged, excludedIds = []) {
  return {
    imported: tagged,
    skipped: 0,
    backfilled: 0,
    errors: 0,
    sessions_seen: tagged,
    sessions_tagged: tagged,
    sessions_excluded: excludedIds.length,
    subagent_files_excluded: 0,
    excluded_ids: excludedIds,
  };
}

/** Importer stand-in: records each call; `answer` returns counters or an Error to throw. */
function fakeImporter(calls, answer = () => counters(0)) {
  return async (_dbModule, _source, provider, opts) => {
    calls.push({ provider, opts });
    const outcome = answer(provider, opts);
    if (outcome instanceof Error) throw outcome;
    return { provider, status: "ok", counters: outcome, ids: [], preExisting: new Set() };
  };
}

/** A paused source row, collecting a second Codex home when `altHome` is given. */
function insertSource(altHome = null) {
  const id = `src_codex_alt_${Math.random().toString(16).slice(2)}`;
  stmts.insertRemoteSource.run(
    id,
    "mybox",
    "mybox",
    null,
    null,
    null,
    null,
    altHome,
    null,
    null,
    0
  );
  return stmts.getRemoteSource.get(id);
}

before(async () => {
  const app = createApp();
  server = await startServer(app, 0);
  BASE = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  if (server) server.close();
  if (db) db.close();
  fs.rmSync(TEMP_DIR, { recursive: true, force: true });
});

describe("second Codex home: validation", () => {
  it("accepts an absolute home and null clears it", () => {
    const v = remoteSync.validateSourceInput({
      label: "x",
      host: "mybox",
      remote_codex_home_alt: ALT_HOME,
    });
    assert.equal(v.remoteCodexHomeAlt, ALT_HOME);
    const cleared = remoteSync.validateSourceInput(
      { label: "x", host: "mybox", remote_codex_home_alt: null },
      true
    );
    assert.equal(cleared.remoteCodexHomeAlt, null);
  });

  it("leaves the home unset when a partial update omits it", () => {
    const v = remoteSync.validateSourceInput({ label: "x", host: "mybox" }, true);
    assert.equal(Object.hasOwn(v, "remoteCodexHomeAlt"), false);
  });

  for (const [name, value] of [
    ["relative", "rel/path"],
    ["parent-traversing", "~/../etc"],
  ]) {
    it(`rejects a ${name} home`, () => {
      assert.throws(
        () =>
          remoteSync.validateSourceInput({
            label: "x",
            host: "mybox",
            remote_codex_home_alt: value,
          }),
        (err) => err.code === "INVALID_REMOTE_HOME"
      );
    });
  }
});

describe("second Codex home: routes", () => {
  it("stores, returns and clears the home", async () => {
    // Created paused: an enabled source syncs over SSH at once.
    const created = await post("/api/remote-sources", {
      label: "mybox",
      host: "mybox",
      remote_codex_home_alt: ALT_HOME,
      enabled: false,
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.source.remote_codex_home_alt, ALT_HOME);
    const id = created.body.source.id;

    const mirror = remoteSync.stagingDir(id, "codex", "alt");
    fs.mkdirSync(mirror, { recursive: true });
    const listed = await fetchJson("/api/remote-sources");
    assert.equal(listed.body.sources.find((s) => s.id === id).remote_codex_home_alt, ALT_HOME);

    const changed = await patch(`/api/remote-sources/${id}`, {
      remote_codex_home_alt: "/home/ada/.codex",
    });
    assert.equal(changed.body.source.remote_codex_home_alt, "/home/ada/.codex");
    assert.equal(fs.existsSync(mirror), true);

    const cleared = await patch(`/api/remote-sources/${id}`, { remote_codex_home_alt: null });
    assert.equal(cleared.body.source.remote_codex_home_alt, null);
    assert.equal(fs.existsSync(mirror), false);
  });

  it("rejects an invalid home with a structured error", async () => {
    const res = await post("/api/remote-sources", {
      label: "mybox",
      host: "mybox",
      remote_codex_home_alt: "rel/path",
      enabled: false,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_REMOTE_HOME");
  });
});

describe("second Codex home: syncSource", () => {
  it("adds no transfer when no second home is set", async () => {
    const calls = [];
    await remoteSync.syncSource({ db, stmts }, insertSource(), {
      importProvider: fakeImporter(calls),
    });
    assert.deepEqual(
      calls.map((c) => c.provider),
      ["claude", "codex", "agy"]
    );
    for (const { opts } of calls) {
      assert.equal(opts.homeOverride, undefined);
      assert.equal(opts.stage, undefined);
    }
  });

  it("mirrors the second home into its own tree and folds it into Codex", async () => {
    const source = insertSource(ALT_HOME);
    const calls = [];
    const events = [];
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: fakeImporter(calls, (provider, opts) => {
        if (provider !== "codex") return counters(0);
        return opts.homeOverride ? counters(5, ["y"]) : counters(3, ["x"]);
      }),
      broadcast: (type, payload) => events.push({ type, payload }),
    });

    assert.equal(calls.length, 4);
    assert.equal(calls[3].provider, "codex");
    assert.equal(calls[3].opts.homeOverride, ALT_HOME);
    assert.equal(calls[3].opts.stage, remoteSync.stagingDir(source.id, "codex", "alt"));
    assert.notEqual(calls[3].opts.stage, remoteSync.stagingDir(source.id, "codex"));

    const row = stmts.getRemoteSource.get(source.id);
    assert.equal(row.status, "ok");
    assert.equal(row.codex_status, "ok");
    assert.equal(result.sessions_tagged, 8);
    assert.deepEqual(result.excluded_ids, ["x", "y"]);
    const codex = result.providers.codex;
    assert.equal(codex.status, "ok");
    assert.equal(codex.sessions_tagged, 8);
    assert.deepEqual(codex.excluded_ids, ["x", "y"]);
    assert.deepEqual(JSON.parse(row.last_sync_counts), result);
    const updated = events.find((e) => e.type === "remote_data.updated");
    assert.equal(updated.payload.providers.codex, "ok");
  });

  it("keeps the main import and reports the second home's failure on Codex", async () => {
    const source = insertSource(ALT_HOME);
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: fakeImporter([], (provider, opts) => {
        if (provider !== "codex") return counters(0);
        return opts.homeOverride ? new Error("rsync failed (exit 23)") : counters(3);
      }),
    });

    const row = stmts.getRemoteSource.get(source.id);
    assert.equal(row.status, "ok");
    assert.equal(row.codex_status, "error");
    assert.equal(row.last_error, null);
    assert.equal(result.sessions_tagged, 3);
    const codex = result.providers.codex;
    assert.equal(codex.status, "error");
    assert.equal(codex.sessions_tagged, 3);
    assert.equal(codex.error, `second Codex home (${ALT_HOME}): rsync failed (exit 23)`);
  });

  it("keeps the second import when the main home is unavailable", async () => {
    const source = insertSource(ALT_HOME);
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: fakeImporter([], (provider, opts) => {
        if (provider !== "codex") return counters(0);
        return opts.homeOverride ? counters(5) : new Error("Codex history directory missing");
      }),
    });

    const row = stmts.getRemoteSource.get(source.id);
    assert.equal(row.status, "ok");
    assert.equal(row.codex_status, "unavailable");
    assert.equal(result.sessions_tagged, 5);
    assert.equal(result.providers.codex.status, "unavailable");
    assert.equal(result.providers.codex.sessions_tagged, 5);
    assert.match(result.providers.codex.error, /history directory missing/);
  });

  it("joins both failures when neither home imports", async () => {
    const source = insertSource(ALT_HOME);
    const result = await remoteSync.syncSource({ db, stmts }, source, {
      importProvider: fakeImporter([], (provider, opts) => {
        if (provider !== "codex") return counters(0);
        throw new Error(opts.homeOverride ? "second broke" : "main broke");
      }),
    });

    const row = stmts.getRemoteSource.get(source.id);
    assert.equal(row.codex_status, "error");
    assert.equal(result.providers.codex.status, "error");
    assert.equal(
      result.providers.codex.error,
      `main broke | second Codex home (${ALT_HOME}): second broke`
    );
  });

  it("stops the sync when the source is edited mid-transfer", async () => {
    const edited = Object.assign(new Error("edited"), { code: "SOURCE_CHANGED" });
    await assert.rejects(
      remoteSync.syncSource({ db, stmts }, insertSource(ALT_HOME), {
        importProvider: fakeImporter([], (_provider, opts) =>
          opts.homeOverride ? edited : counters(1)
        ),
      }),
      (err) => err.code === "SOURCE_CHANGED"
    );
  });
});
