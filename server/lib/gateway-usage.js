/**
 * @file Token usage as the magpie gateways metered it, one row per request.
 * A gateway's usage listing is the only record of the requests an agent never
 * writes to its transcript (failed, auxiliary and internal ones) and of history
 * older than the transcript store keeps. `syncGatewayUsage` copies a listing
 * into the `gateway_usage` table — from this machine's gateways over loopback
 * HTTP, or from a remote source's gateways through one read-only program that
 * lib/remote-sync.js runs over ssh — and `gatewayCoverage` tells
 * lib/scoped-stats.js which (source, provider) pairs are read from it instead
 * of from transcripts. Only usage fields ever leave a gateway row: account,
 * key and endpoint fields stay on the gateway.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

"use strict";

const DAY_MS = 86_400_000;
const PAGE_LIMIT = 500;
// Bounds one listing at 500,000 rows.
const MAX_PAGES = 1000;
const PAGE_TIMEOUT_MS = 30_000;
// Rows written per transaction, so a first full read does not hold the event loop.
const INSERT_BATCH = 5000;
// A regular re-read rewrites what came in since shortly before the previous
// one, so a request the gateway was still writing is picked up.
const OVERLAP_MS = 10 * 60_000;
// A gateway whose last successful read is older than this is reported as late.
const STALE_MS = 15 * 60_000;
// Gateway agents the dashboard reports from gateway rows. Antigravity keeps its
// session-based usage.
const AGENT_PROVIDERS = { claude: "claude", codex: "codex", opencode: "opencode" };
const PERIODS = new Set(["all", "7d", "today"]);

/** `DASHBOARD_GATEWAY_USAGE=0` keeps token usage read from transcripts only. */
function gatewayUsageEnabled() {
  return process.env.DASHBOARD_GATEWAY_USAGE !== "0";
}

/**
 * Loopback ports of a machine's magpie gateways, from "3425, 3426" (or a number
 * list). `0` and a blank value mean none. Returns null when any item is not a
 * port between 1 and 65535.
 */
function parseGatewayPorts(value) {
  if (value === null || value === undefined) return [];
  const items = (Array.isArray(value) ? value : String(value).split(",")).map((item) =>
    String(item).trim()
  );
  if (items.length === 1 && items[0] === "0") return [];
  const ports = new Set();
  for (const item of items) {
    if (!item) continue;
    if (!/^\d{1,5}$/.test(item)) return null;
    const port = Number(item);
    if (port < 1 || port > 65535) return null;
    ports.add(port);
  }
  return [...ports].sort((a, b) => a - b);
}

/** Stored form of a gateway list: "3425,3426", or null for none. */
function formatGatewayPorts(ports) {
  return ports.length ? ports.join(",") : null;
}

/** This machine's gateways: `DASHBOARD_MAGPIE_GATEWAY_PORTS`, by default 3425. */
function localGatewayPorts() {
  const configured = process.env.DASHBOARD_MAGPIE_GATEWAY_PORTS;
  const ports = parseGatewayPorts(
    configured === undefined || !configured.trim() ? "3425" : configured
  );
  return ports || [];
}

const STAMP_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}:\d{2})?$/;

/** Epoch ms of a gateway `t` ("2026-12-06T01:45:36.246139+08:00"); NaN when unreadable. */
function parseGatewayTime(value) {
  const match = typeof value === "string" ? STAMP_RE.exec(value.trim()) : null;
  return match ? Date.parse(`${match[1]}${match[2] || "Z"}`) : NaN;
}

const tokens = (value) => (Number.isFinite(value) && value > 0 ? Math.round(value) : 0);
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : null);

/**
 * The usage fields of one gateway row, as `insertGatewayUsage` takes them
 * after `source` and `port`. null when the row has no readable time.
 */
function projectGatewayRow(row) {
  const at = parseGatewayTime(row?.t);
  if (!Number.isFinite(at)) return null;
  return [
    at,
    text(row.agent, 64) ?? "",
    text(row.model, 128) ?? "",
    tokens(row.in),
    tokens(row.out),
    tokens(row.cache_read),
    tokens(row.cache_write),
    Object.hasOwn(AGENT_PROVIDERS, row.agent) ? AGENT_PROVIDERS[row.agent] : null,
    Number.isFinite(row.cost) && row.cost > 0 ? row.cost : 0,
    Number.isInteger(row.status) ? row.status : 0,
    text(row.session, 128)?.trim() || text(row.native_session, 128)?.trim() || null,
    text(row.kind, 64),
  ];
}

function gatewayPageUrl(port, period, offset) {
  return `http://127.0.0.1:${port}/v1/magpie/usage/requests?period=${period}&limit=${PAGE_LIMIT}&offset=${offset}`;
}

async function readGatewayPage(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`gateway answered ${response.status}`);
  return response.json();
}

// Another service on the port must not be mistaken for a gateway.
function assertListing(page) {
  if (!page || !Array.isArray(page.rows)) {
    throw new Error("gateway returned an unexpected listing");
  }
}

const describe = (error) =>
  `${String(error?.message || error).slice(0, 500)}${error?.cause?.code ? ` (${error.cause.code})` : ""}`;

/**
 * Read one period from each given gateway on this machine's loopback interface.
 *
 * @param {{port:number, period:string}[]} requests
 * @param {{request?:(url:string)=>Promise<object>}} options `request` replaces
 *   the HTTP call, for tests.
 * @returns {Promise<Map<number, object[]|Error>>} raw rows per port, or the
 *   error of a gateway that could not be read
 */
async function readLocalGateways(requests, { request = readGatewayPage } = {}) {
  const listing = new Map();
  for (const { port, period } of requests) {
    try {
      const rows = [];
      for (let offset = 0; ; offset += PAGE_LIMIT) {
        if (offset >= PAGE_LIMIT * MAX_PAGES) {
          throw new Error("gateway listing exceeded the page budget");
        }
        const page = await request(gatewayPageUrl(port, period, offset));
        assertListing(page);
        rows.push(...page.rows);
        if (page.rows.length < PAGE_LIMIT || offset + PAGE_LIMIT >= Number(page.total)) break;
      }
      listing.set(port, rows);
    } catch (error) {
      listing.set(port, error);
    }
  }
  return listing;
}

// Runs on a source's machine as its login user (`python3 -`), one argument per
// gateway as `<port>:<period>`. For each gateway it prints one JSON header line
// and then one JSON line per request, usage fields only. It makes GET requests
// to 127.0.0.1 on the given ports and nothing else.
const REMOTE_GATEWAY_SCRIPT = `import json
import sys
import urllib.request

LIMIT = 500
FIELDS = ("t", "agent", "model", "in", "out", "cache_read", "cache_write",
          "cost", "status", "session", "native_session", "kind")


def emit(value):
    sys.stdout.write(json.dumps(value, separators=(",", ":")) + "\\n")


def read(port, period):
    rows = []
    offset = 0
    while True:
        if offset >= LIMIT * 1000:
            raise RuntimeError("listing exceeded the page budget")
        url = "http://127.0.0.1:%d/v1/magpie/usage/requests?period=%s&limit=%d&offset=%d"
        with urllib.request.urlopen(url % (port, period, LIMIT, offset), timeout=30) as response:
            page = json.loads(response.read().decode("utf-8"))
        if not isinstance(page, dict) or not isinstance(page.get("rows"), list):
            raise RuntimeError("unexpected listing")
        rows.extend(page["rows"])
        total = page.get("total")
        if len(page["rows"]) < LIMIT or not isinstance(total, int) or offset + LIMIT >= total:
            break
        offset += LIMIT
    return rows


for spec in sys.argv[1:]:
    port, _, period = spec.partition(":")
    try:
        port = int(port)
        rows = read(port, period)
    except Exception as error:
        emit({"port": port, "error": str(error)[:300]})
        continue
    emit({"port": port, "rows": len(rows)})
    for row in rows:
        if isinstance(row, dict):
            emit({name: row[name] for name in FIELDS if name in row})
`;

/**
 * The program's output as `syncGatewayUsage` reads a listing: rows per port,
 * or an Error for a gateway that could not be read.
 */
function parseGatewayCapture(output) {
  const listing = new Map();
  let rows = null;
  for (const line of String(output).split("\n")) {
    if (!line.trim()) continue;
    let value;
    try {
      value = JSON.parse(line);
    } catch {
      value = null;
    }
    if (!value || typeof value !== "object")
      throw new Error("gateway usage output is not readable");
    // A header carries a count or an error; a request row carries neither.
    if (Object.hasOwn(value, "rows") || Object.hasOwn(value, "error")) {
      rows = value.error ? new Error(String(value.error).slice(0, 500)) : [];
      listing.set(Number(value.port), rows);
    } else if (Array.isArray(rows)) {
      rows.push(value);
    } else {
      throw new Error("gateway usage output is not readable");
    }
  }
  return listing;
}

const localDay = (at) => {
  const date = new Date(at);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

/**
 * Which listing the next read of a gateway needs. `today` is cheap and covers
 * a regularly read gateway; the last seven days are re-read across a local day
 * change (a gateway's own day may start elsewhere) and after a longer pause.
 */
function gatewayPeriod(state, now) {
  if (!state?.last_sync_at) return "all";
  const gap = now - state.last_sync_at;
  if (gap > 6 * DAY_MS) return "all";
  if (gap >= DAY_MS || localDay(now) !== localDay(state.last_sync_at)) return "7d";
  return "today";
}

/**
 * Replace each gateway's stored usage with what it lists now. A gateway that
 * cannot be read keeps its last copy and is recorded as failing; the other
 * gateways are still written.
 *
 * @param {object} dbModule require("../db") (or an isolated equivalent)
 * @param {{source:string, gateways:number[], read:Function, assertCurrent?:()=>void}} options
 *   `gateways` are loopback ports. `read(requests)` resolves, per requested
 *   `{ port, period }`, to the raw rows of that period or an Error.
 *   `assertCurrent` runs after the read and before the first write.
 * @returns {Promise<{status:string, gateways:object[]}>} what happened per gateway
 */
async function syncGatewayUsage(dbModule, { source, gateways, read, assertCurrent }) {
  const { stmts, db } = dbModule;
  if (!gateways.length) return { status: "ok", gateways: [] };
  // Keep response identifiers only for the local read path. Never retain
  // gateway account, key or endpoint fields.
  const detailed = source === "local" && stmts.insertMeteredRequest;
  const project = (entry) => {
    const row = projectGatewayRow(entry);
    if (!row || !detailed) return row;
    return [
      ...row,
      typeof entry.response_id === "string" && entry.response_id.length <= 256
        ? entry.response_id
        : null,
      text(entry.native_session, 128)?.trim() || null,
      text(entry.t, 48),
    ];
  };
  const now = Date.now();
  const requests = gateways.map((port) => ({
    port,
    state: stmts.getGatewaySyncState.get(source, port),
  }));
  let listing = null;
  let failure = null;
  try {
    listing = await read(
      requests.map(({ port, state }) => ({ port, period: gatewayPeriod(state, now) }))
    );
  } catch (error) {
    failure = error;
  }
  if (assertCurrent) assertCurrent();

  const results = [];
  for (const { port, state } of requests) {
    let period = gatewayPeriod(state, now);
    const entry = listing?.get(port);
    const error = failure || (entry instanceof Error ? entry : null);
    if (error || !Array.isArray(entry)) {
      const message = describe(error || new Error("gateway listing is missing"));
      // A gateway that stays unreadable is recorded once, not on every read.
      if (state?.status !== "error" || state.last_error !== message) {
        stmts.setGatewaySyncError.run(source, port, message);
      }
      results.push({ port, status: "error", error: message });
      continue;
    }
    const oldestOf = (list) => list.reduce((oldest, row) => Math.min(oldest, row[0]), Infinity);
    let rows = entry.map(project).filter(Boolean);
    let oldest = oldestOf(rows);
    // A gateway may keep another timezone, so its day can start after the last
    // read: what fell before its midnight is not in today's listing.
    if (period === "today" && rows.length && oldest > state.last_sync_at) {
      try {
        const week = (await read([{ port, period: "7d" }])).get(port);
        if (Array.isArray(week)) {
          rows = week.map(project).filter(Boolean);
          oldest = oldestOf(rows);
          period = "7d";
        }
      } catch {
        /* Today's rows are still written; the next full read catches up. */
      }
      if (assertCurrent) assertCurrent();
    }
    // From `since` on, the listing is the whole truth. It is never later than
    // the listing's oldest row, and a full re-read starts there. What the
    // listing holds from before the window is left as the last read stored it.
    const since =
      rows.length && period === "today"
        ? Math.max(oldest, state.last_sync_at - OVERLAP_MS)
        : oldest;
    rows = rows.filter((row) => row[0] >= since);
    for (let i = 0; i < Math.max(rows.length, 1); i += INSERT_BATCH) {
      db.exec("BEGIN");
      try {
        if (i === 0 && rows.length) stmts.deleteGatewayUsageSince.run(source, port, since);
        for (const row of rows.slice(i, i + INSERT_BATCH)) {
          (detailed || stmts.insertGatewayUsage).run(source, port, ...row);
        }
        if (i + INSERT_BATCH >= rows.length) {
          stmts.setGatewaySyncResult.run(
            source,
            port,
            now,
            period === "today" ? (state?.last_full_at ?? now) : now,
            stmts.countGatewayUsage.get(source, port).n
          );
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      if (i + INSERT_BATCH < rows.length) await new Promise((resolve) => setImmediate(resolve));
    }
    results.push({ port, status: "ok", period, rows: rows.length });
  }
  return {
    status: results.some((item) => item.status === "error") ? "error" : "ok",
    gateways: results,
  };
}

/** The WHERE clause that narrows `gateway_usage` the way sessions are narrowed. */
function gatewayScope(sources, providers) {
  const clauses = ["provider IS NOT NULL"];
  const params = [];
  for (const [column, list] of [
    ["source", sources],
    ["provider", providers],
  ]) {
    if (list?.length) {
      clauses.push(`${column} IN (${list.map(() => "?").join(",")})`);
      params.push(...list);
    }
  }
  return { where: clauses.join(" AND "), params };
}

/**
 * Every metered request in scope, oldest first, inside `[from, to)` (epoch ms;
 * either bound may be infinite).
 */
function gatewayUsageRows(db, sources, providers, from, to) {
  const { where, params } = gatewayScope(sources, providers);
  const window = [];
  if (Number.isFinite(from)) {
    window.push("at >= ?");
    params.push(from);
  }
  if (Number.isFinite(to)) {
    window.push("at < ?");
    params.push(to);
  }
  const scope = window.length ? ` AND ${window.join(" AND ")}` : "";
  return db
    .prepare(
      `SELECT at, provider, model, input_tokens, output_tokens, cache_read_tokens,
              cache_write_tokens, cost
       FROM gateway_usage WHERE ${where}${scope} ORDER BY at`
    )
    .all(...params);
}

/**
 * (source, provider) pairs that have gateway usage, and so are no longer read
 * from transcripts. An unreadable table (a database built without it) covers
 * nothing.
 */
function gatewayCoverage(db, sources, providers) {
  const { where, params } = gatewayScope(sources, providers);
  try {
    return new Set(
      db
        .prepare(`SELECT DISTINCT source, provider FROM gateway_usage WHERE ${where}`)
        .all(...params)
        .map((row) => `${row.source}|${row.provider}`)
    );
  } catch {
    return new Set();
  }
}

/**
 * Whether the usage in scope comes from gateways, and whether their last reads
 * succeeded recently — for the Analytics page to say so.
 */
function gatewayUsageStatus(dbModule, sources, providers) {
  const covered = gatewayCoverage(dbModule.db, sources, providers);
  const status = { applies: covered.size > 0, stale: false, sources: [] };
  const origins = new Set([...covered].map((pair) => pair.slice(0, pair.indexOf("|"))));
  const now = Date.now();
  for (const source of origins) {
    const states = dbModule.stmts.listGatewaySyncStates.all(source);
    const synced = states.map((state) => state.last_sync_at || 0);
    const lastSyncAt = synced.length ? Math.max(...synced) : 0;
    const error = states.find((state) => state.status === "error")?.last_error || null;
    // Late: a read failed, or none succeeded for longer than a regular poll.
    const stale = !!error || !lastSyncAt || now - lastSyncAt > STALE_MS;
    status.sources.push({
      source,
      // A remote source's display name; this machine has none.
      label:
        source === "local" ? null : (dbModule.stmts.getRemoteSource.get(source)?.label ?? source),
      status: error ? "error" : "ok",
      stale,
      last_sync_at: lastSyncAt ? new Date(lastSyncAt).toISOString() : null,
      error,
      gateways: states.length,
    });
    status.stale = status.stale || stale;
  }
  return status;
}

module.exports = {
  AGENT_PROVIDERS,
  OVERLAP_MS,
  PERIODS,
  REMOTE_GATEWAY_SCRIPT,
  STALE_MS,
  formatGatewayPorts,
  gatewayCoverage,
  gatewayPageUrl,
  gatewayPeriod,
  gatewayUsageEnabled,
  gatewayUsageRows,
  gatewayUsageStatus,
  localGatewayPorts,
  parseGatewayCapture,
  parseGatewayPorts,
  parseGatewayTime,
  projectGatewayRow,
  readLocalGateways,
  syncGatewayUsage,
};
