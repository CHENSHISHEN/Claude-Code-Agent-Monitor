/**
 * @file Tests for token usage read from a magpie gateway instead of from
 * transcripts: which ports a configuration names, what is kept from a gateway
 * row, which listing a sync reads and what it replaces, how a covered (source,
 * provider) pair leaves the transcript path, that the gateway's own cost stands
 * in for the rate cards, and what the Analytics endpoint reports about it.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { once } = require("node:events");

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), `gateway-usage-${process.pid}-`));
process.env.NODE_ENV = "test";
process.env.CLAUDE_HOME = path.join(ROOT, "claude");
process.env.CODEX_HOME = path.join(ROOT, "codex");
// The dashboard-specific override outranks CODEX_HOME, so pin both.
process.env.DASHBOARD_CODEX_HOME = process.env.CODEX_HOME;
process.env.DASHBOARD_AGY_HOME = path.join(ROOT, "agy");
process.env.DASHBOARD_DATA_DIR = path.join(ROOT, "data");
process.env.DASHBOARD_DB_PATH = path.join(ROOT, "data", "dashboard.db");
process.env.DASHBOARD_REMOTE_SYNC_MS = "0";
process.env.DASHBOARD_LIVENESS_PROBE = "0";
process.env.DASHBOARD_MAGPIE_SYNC_MS = "0";
delete process.env.DASHBOARD_GATEWAY_USAGE;

const dbModule = require("../db");
const { db, stmts } = dbModule;
const { createApp, startServer, startLocalMagpieUsageSync } = require("../index");
const { calculateProviderCost } = require("../routes/pricing");
const gateway = require("../lib/gateway-usage");
const scoped = require("../lib/scoped-stats");

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const REMOTE = "src_gw";

after(() => {
  if (db?.open) db.close();
  fs.rmSync(ROOT, { recursive: true, force: true });
});

/** One raw gateway row; only the fields a gateway is asked for. */
function row(t, agent, model, input, output, extra = {}) {
  return {
    t,
    agent,
    model,
    in: input,
    out: output,
    cache_read: 0,
    cache_write: 0,
    cost: 0,
    status: 200,
    // Fields a sync must drop: they name accounts, keys and endpoints.
    host: "gw.example",
    ep: "/v1/messages",
    req: "req_1",
    rid: "rid_1",
    providerKeyId: "key_1",
    providerName: "Account A",
    accounts: ["a@example.test"],
    ...extra,
  };
}

const stamp = (at) => new Date(at).toISOString().replace(".000Z", "Z");

/** A listing by period per port, as the gateway would answer. */
const listing = (byPortAndPeriod) => async (requests) => {
  calls.push(requests);
  return new Map(requests.map(({ port, period }) => [port, byPortAndPeriod[port]?.[period] ?? []]));
};
let calls = [];
const requested = () =>
  calls.flatMap((request) => request.map(({ port, period }) => `${port}:${period}`));

const stored = (source, port) =>
  db
    .prepare(
      "SELECT at, agent, model, input_tokens, output_tokens, cost FROM gateway_usage WHERE source = ? AND port = ? ORDER BY at, model"
    )
    .all(source, port);
const state = (source, port) => stmts.getGatewaySyncState.get(source, port);

describe("gateway configuration", () => {
  it("names loopback ports and rejects anything else", () => {
    assert.deepEqual(gateway.parseGatewayPorts("3425"), [3425]);
    assert.deepEqual(gateway.parseGatewayPorts(" 3426, 3425 ,3426"), [3425, 3426]);
    assert.deepEqual(gateway.parseGatewayPorts([3425, "3426"]), [3425, 3426]);
    assert.deepEqual(gateway.parseGatewayPorts(3425), [3425]);
    assert.deepEqual(gateway.parseGatewayPorts(null), []);
    assert.deepEqual(gateway.parseGatewayPorts(""), []);
    assert.deepEqual(gateway.parseGatewayPorts("0"), []);
    for (const invalid of [
      "abc",
      "3425,abc",
      "0,3425",
      "65536",
      "70000",
      "-1",
      "3425:1",
      "http://x",
    ]) {
      assert.equal(gateway.parseGatewayPorts(invalid), null, invalid);
    }
    assert.equal(gateway.formatGatewayPorts([3425, 3426]), "3425,3426");
    assert.equal(gateway.formatGatewayPorts([]), null);
  });

  it("reads this machine's ports from the environment, 3425 unless told otherwise", () => {
    delete process.env.DASHBOARD_MAGPIE_GATEWAY_PORTS;
    assert.deepEqual(gateway.localGatewayPorts(), [3425]);
    process.env.DASHBOARD_MAGPIE_GATEWAY_PORTS = "3425,3426";
    assert.deepEqual(gateway.localGatewayPorts(), [3425, 3426]);
    process.env.DASHBOARD_MAGPIE_GATEWAY_PORTS = "0";
    assert.deepEqual(gateway.localGatewayPorts(), []);
    process.env.DASHBOARD_MAGPIE_GATEWAY_PORTS = "not a port";
    assert.deepEqual(gateway.localGatewayPorts(), []);
    delete process.env.DASHBOARD_MAGPIE_GATEWAY_PORTS;
  });

  it("is on unless DASHBOARD_GATEWAY_USAGE=0", () => {
    assert.equal(gateway.gatewayUsageEnabled(), true);
    process.env.DASHBOARD_GATEWAY_USAGE = "0";
    assert.equal(gateway.gatewayUsageEnabled(), false);
    delete process.env.DASHBOARD_GATEWAY_USAGE;
  });
});

describe("gateway rows", () => {
  it("reads the timestamp shapes a gateway writes", () => {
    assert.equal(
      gateway.parseGatewayTime("2026-12-06T01:45:36.246139+08:00"),
      Date.parse("2026-12-05T17:45:36.246Z")
    );
    assert.equal(
      gateway.parseGatewayTime("2026-11-20T05:00:00.12345-06:00"),
      Date.parse("2026-11-20T11:00:00.123Z")
    );
    assert.equal(
      gateway.parseGatewayTime("2026-11-25T10:14:28Z"),
      Date.parse("2026-11-25T10:14:28Z")
    );
    for (const invalid of [
      "yesterday",
      1796492736,
      "2026-12-06",
      "2026-12-06T01:45:36+0800",
      null,
    ]) {
      assert.ok(Number.isNaN(gateway.parseGatewayTime(invalid)), String(invalid));
    }
  });

  it("keeps the usage fields and drops everything else", () => {
    const at = Date.parse("2026-10-01T02:00:00.500Z");
    assert.deepEqual(
      gateway.projectGatewayRow(
        row("2026-10-01T10:00:00.500123+08:00", "claude", "glm-5.4", 100.6, 10, {
          cache_read: 1000,
          cache_write: 7,
          cost: 0.5,
          status: 200,
          session: "s-1",
          kind: "compact",
        })
      ),
      [at, "claude", "glm-5.4", 101, 10, 1000, 7, "claude", 0.5, 200, "s-1", "compact"]
    );
  });

  it("maps only the agents the dashboard reports from a gateway", () => {
    const at = Date.parse("2026-10-01T10:00:00Z");
    for (const agent of ["codex", "opencode"]) {
      assert.equal(gateway.projectGatewayRow(row(stamp(at), agent, "m", 1, 1))[7], agent);
    }
    for (const agent of ["agy", "other", "constructor", "__proto__", undefined]) {
      assert.equal(
        gateway.projectGatewayRow(row(stamp(at), agent, "m", 1, 1))[7],
        null,
        String(agent)
      );
    }
  });

  it("fills in what a row leaves out and skips one without a time", () => {
    assert.deepEqual(
      gateway.projectGatewayRow({ t: stamp(0), agent: "codex", model: "gpt-x", in: -5, out: "7" }),
      [0, "codex", "gpt-x", 0, 0, 0, 0, "codex", 0, 0, null, null]
    );
    assert.equal(gateway.projectGatewayRow({ agent: "codex", model: "gpt-x", in: 5 }), null);
    assert.equal(gateway.projectGatewayRow(null), null);
  });
});

describe("which listing a sync reads", () => {
  const now = Date.UTC(2026, 11, 6, 12);
  it("starts with everything, then reads today", () => {
    assert.equal(gateway.gatewayPeriod(undefined, now), "all");
    assert.equal(gateway.gatewayPeriod({}, now), "all");
    assert.equal(gateway.gatewayPeriod({ last_sync_at: now - MINUTE }, now), "today");
  });
  it("re-reads the week across a longer pause and everything after a long one", () => {
    assert.equal(gateway.gatewayPeriod({ last_sync_at: now - DAY }, now), "7d");
    assert.equal(gateway.gatewayPeriod({ last_sync_at: now - 3 * DAY }, now), "7d");
    assert.equal(gateway.gatewayPeriod({ last_sync_at: now - 6 * DAY - MINUTE }, now), "all");
  });
  it("re-reads the week across a local day change", () => {
    // 00:30 and 23:30 of the previous local day are a shorter pause than a day.
    const morning = new Date(2026, 11, 6, 0, 30).getTime();
    const evening = new Date(2026, 11, 5, 23, 30).getTime();
    assert.equal(gateway.gatewayPeriod({ last_sync_at: evening }, morning), "7d");
  });
});

const T0 = Date.UTC(2026, 9, 1, 12);

describe("a sync", () => {
  let fullReadAt;
  const A = row(stamp(T0 - 2 * DAY), "claude", "gw-a", 1, 1);
  const B = row(stamp(T0), "claude", "gw-a", 2, 2);
  const C = row(stamp(T0 + HOUR), "codex", "gw-c", 3, 3);

  it("reads everything once and writes what it read, per gateway", async () => {
    calls = [];
    const recent = Date.now() - 5 * MINUTE;
    const first = row(stamp(recent), "claude", "gw-e", 4, 1);
    const result = await gateway.syncGatewayUsage(dbModule, {
      source: "local",
      gateways: [3425, 3426],
      read: listing({
        3425: {
          all: [C, A, A, B, first, { t: "soon", agent: "claude", model: "x", in: 9, out: 9 }],
        },
        3426: { all: [B] },
      }),
    });
    assert.deepEqual(requested(), ["3425:all", "3426:all"]);
    assert.deepEqual(result, {
      status: "ok",
      gateways: [
        { port: 3425, status: "ok", period: "all", rows: 5 },
        { port: 3426, status: "ok", period: "all", rows: 1 },
      ],
    });
    // A is listed twice and stored once; the row without a time is skipped.
    assert.deepEqual(stored("local", 3425), [
      {
        at: T0 - 2 * DAY,
        agent: "claude",
        model: "gw-a",
        input_tokens: 1,
        output_tokens: 1,
        cost: 0,
      },
      { at: T0, agent: "claude", model: "gw-a", input_tokens: 2, output_tokens: 2, cost: 0 },
      { at: T0 + HOUR, agent: "codex", model: "gw-c", input_tokens: 3, output_tokens: 3, cost: 0 },
      { at: recent, agent: "claude", model: "gw-e", input_tokens: 4, output_tokens: 1, cost: 0 },
    ]);
    assert.deepEqual(stored("local", 3426), [
      { at: T0, agent: "claude", model: "gw-a", input_tokens: 2, output_tokens: 2, cost: 0 },
    ]);
    const saved = state("local", 3425);
    assert.equal(saved.status, "ok");
    assert.equal(saved.last_error, null);
    assert.equal(saved.row_count, 4);
    assert.ok(Math.abs(saved.last_sync_at - Date.now()) < 5000);
    assert.equal(saved.last_full_at, saved.last_sync_at);
    fullReadAt = saved.last_sync_at;
  });

  it("then reads today and replaces only what came in since the last read", async () => {
    calls = [];
    const recent = Date.now() - 4 * MINUTE;
    // The row written a moment ago now reads differently, and a new one arrived.
    const result = await gateway.syncGatewayUsage(dbModule, {
      source: "local",
      gateways: [3425],
      read: listing({
        3425: {
          today: [
            row(stamp(Date.now()), "claude", "gw-d", 5, 5),
            row(stamp(recent), "claude", "gw-e", 4, 2),
            // Before the window: left alone even though the listing no longer has it.
            { ...B, out: 9 },
          ],
        },
      }),
    });
    assert.deepEqual(requested(), ["3425:today"]);
    // Two rows fell inside the window; the one from before it was not written.
    assert.deepEqual(result, {
      status: "ok",
      gateways: [{ port: 3425, status: "ok", period: "today", rows: 2 }],
    });
    const rows = stored("local", 3425);
    // A, B and C are older than the window and unchanged; the recent row was replaced.
    assert.deepEqual(
      rows.map((r) => [r.model, r.input_tokens, r.output_tokens]),
      [
        ["gw-a", 1, 1],
        ["gw-a", 2, 2],
        ["gw-c", 3, 3],
        ["gw-e", 4, 2],
        ["gw-d", 5, 5],
      ]
    );
    const saved = state("local", 3425);
    assert.equal(saved.row_count, 5);
    // A regular read is not a full one: the last full read stays on record.
    assert.equal(saved.last_full_at, fullReadAt);
  });

  it("re-reads the week when the gateway's day starts after the last read", async () => {
    calls = [];
    const beforeMidnight = row(stamp(Date.now() - 10 * MINUTE), "claude", "gw-late", 7, 7);
    // The last read ran before the gateway's day began.
    stmts.setGatewaySyncResult.run(
      "local",
      3426,
      Date.now() - 20 * MINUTE,
      Date.now() - 20 * MINUTE,
      1
    );
    const result = await gateway.syncGatewayUsage(dbModule, {
      source: "local",
      gateways: [3426],
      // Today's listing starts later than the last read: the gateway keeps
      // another day boundary, so what fell before its midnight is not in it.
      read: listing({
        3426: { today: [beforeMidnight], "7d": [B, C, beforeMidnight] },
      }),
    });
    assert.deepEqual(requested(), ["3426:today", "3426:7d"]);
    assert.deepEqual(result, {
      status: "ok",
      gateways: [{ port: 3426, status: "ok", period: "7d", rows: 3 }],
    });
    assert.equal(stored("local", 3426).length, 3);
    const saved = state("local", 3426);
    assert.equal(saved.last_full_at, saved.last_sync_at);
  });

  it("records a gateway that cannot be read and keeps its copy", async () => {
    const before = stored("local", 3426);
    const savedBefore = state("local", 3426);
    calls = [];
    const result = await gateway.syncGatewayUsage(dbModule, {
      source: "local",
      gateways: [3426, 3425],
      read: async (requests) =>
        new Map([
          [3426, new Error("connection refused")],
          [3425, requests[1] && []],
        ]),
    });
    assert.deepEqual(result, {
      status: "error",
      gateways: [
        { port: 3426, status: "error", error: "connection refused" },
        { port: 3425, status: "ok", period: "today", rows: 0 },
      ],
    });
    assert.deepEqual(stored("local", 3426), before);
    const saved = state("local", 3426);
    assert.equal(saved.status, "error");
    assert.equal(saved.last_error, "connection refused");
    assert.equal(saved.last_sync_at, savedBefore.last_sync_at);
  });

  it("reads the week after a pause of a day and replaces that whole week", async () => {
    calls = [];
    const savedBefore = state("local", 3425);
    stmts.setGatewaySyncResult.run(
      "local",
      3425,
      Date.now() - 2 * DAY,
      savedBefore.last_full_at,
      savedBefore.row_count
    );
    const result = await gateway.syncGatewayUsage(dbModule, {
      source: "local",
      gateways: [3425],
      // The listing no longer has the row from five minutes before the first read.
      read: listing({ 3425: { "7d": [A, B, C] } }),
    });
    assert.deepEqual(requested(), ["3425:7d"]);
    assert.deepEqual(result.gateways, [{ port: 3425, status: "ok", period: "7d", rows: 3 }]);
    assert.deepEqual(
      stored("local", 3425).map((r) => r.model),
      ["gw-a", "gw-a", "gw-c"]
    );
    assert.equal(state("local", 3425).row_count, 3);
  });

  it("writes nothing when the whole read fails, or the source changed meanwhile", async () => {
    const before = stored("local", 3425).length;
    const failed = await gateway.syncGatewayUsage(dbModule, {
      source: "src_none",
      gateways: [3425],
      read: async () => {
        throw new Error("ssh timed out");
      },
    });
    assert.deepEqual(failed, {
      status: "error",
      gateways: [{ port: 3425, status: "error", error: "ssh timed out" }],
    });
    assert.equal(state("src_none", 3425).status, "error");
    assert.equal(stored("src_none", 3425).length, 0);
    await assert.rejects(
      gateway.syncGatewayUsage(dbModule, {
        source: "src_none",
        gateways: [3425],
        read: listing({ 3425: { all: [A] } }),
        assertCurrent: () => {
          throw new Error("changed");
        },
      }),
      /changed/
    );
    assert.equal(stored("src_none", 3425).length, 0);
    assert.equal(stored("local", 3425).length, before);
    // A listing that is not there is an error, not an empty gateway.
    const missing = await gateway.syncGatewayUsage(dbModule, {
      source: "src_none",
      gateways: [3426],
      read: async () => new Map(),
    });
    assert.equal(missing.gateways[0].error, "gateway listing is missing");
  });

  it("reads a gateway on this machine page by page", async () => {
    const urls = [];
    const page = (rows, total) => ({ rows, total });
    const full = Array.from({ length: 500 }, (_, i) => row(stamp(T0 + i), "claude", "gw-a", 1, 1));
    const tail = Array.from({ length: 150 }, (_, i) =>
      row(stamp(T0 + 500 + i), "claude", "gw-a", 1, 1)
    );
    const read = await gateway.readLocalGateways(
      [
        { port: 3425, period: "all" },
        { port: 3426, period: "today" },
        { port: 3427, period: "today" },
      ],
      {
        request: async (url) => {
          urls.push(url);
          if (url.includes(":3425")) {
            const offset = Number(new URL(url).searchParams.get("offset"));
            return offset === 0 ? page(full, 650) : page(tail, 650);
          }
          if (url.includes(":3426")) return { total: 0 };
          throw new Error("fetch failed");
        },
      }
    );
    assert.deepEqual(urls, [
      gateway.gatewayPageUrl(3425, "all", 0),
      gateway.gatewayPageUrl(3425, "all", 500),
      gateway.gatewayPageUrl(3426, "today", 0),
      gateway.gatewayPageUrl(3427, "today", 0),
    ]);
    assert.equal(
      gateway.gatewayPageUrl(3425, "7d", 500),
      "http://127.0.0.1:3425/v1/magpie/usage/requests?period=7d&limit=500&offset=500"
    );
    assert.equal(read.get(3425).length, 650);
    assert.ok(read.get(3426) instanceof Error, "another service on the port is not a gateway");
    assert.match(read.get(3426).message, /unexpected listing/);
    assert.match(read.get(3427).message, /fetch failed/);
  });

  it("runs in the local magpie poll", async () => {
    calls = [];
    process.env.DASHBOARD_MAGPIE_SYNC_MS = "600000";
    try {
      startLocalMagpieUsageSync({
        gateways: [3429],
        bootDelayMs: 0,
        dbModule,
        readGateways: listing({ 3429: { all: [row(stamp(T0), "opencode", "gw-o", 8, 8)] } }),
      });
      for (let i = 0; i < 50 && !state("local", 3429); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    } finally {
      process.env.DASHBOARD_MAGPIE_SYNC_MS = "0";
    }
    assert.deepEqual(requested(), ["3429:all"]);
    assert.equal(stored("local", 3429).length, 1);
  });
});

describe("a source's gateways over ssh", () => {
  it("reads the program's output: rows per gateway, or its error", () => {
    const output = [
      JSON.stringify({ port: 3426, error: "Connection refused" }),
      JSON.stringify({ port: 3425, rows: 2 }),
      JSON.stringify({ t: stamp(T0), agent: "claude", model: "m", in: 1, out: 2, host: "x" }),
      "",
      JSON.stringify({ t: stamp(T0 + 1), agent: "codex", model: "m", in: 3, out: 4 }),
    ].join("\n");
    const read = gateway.parseGatewayCapture(output);
    assert.equal(read.get(3426).message, "Connection refused");
    assert.deepEqual(read.get(3425), [
      { t: stamp(T0), agent: "claude", model: "m", in: 1, out: 2, host: "x" },
      { t: stamp(T0 + 1), agent: "codex", model: "m", in: 3, out: 4 },
    ]);
  });

  it("refuses output it cannot read", () => {
    for (const output of [
      "not json",
      "[]",
      '{"port":1,"rows":1}\nnot json',
      '{"t":"x"}\n{"port":1}',
    ]) {
      assert.throws(() => gateway.parseGatewayCapture(output), /not readable/, output);
    }
    assert.equal(gateway.parseGatewayCapture("").size, 0);
  });

  it("sends a program that only reads loopback gateways and prints usage fields", () => {
    const script = gateway.REMOTE_GATEWAY_SCRIPT;
    assert.match(
      script,
      /urllib\.request\.urlopen\(url % \(port, period, LIMIT, offset\), timeout=30\)/
    );
    assert.match(
      script,
      /http:\/\/127\.0\.0\.1:%d\/v1\/magpie\/usage\/requests\?period=%s&limit=%d&offset=%d/
    );
    assert.doesNotMatch(script, /(?<![a-z])open\(|subprocess|os\.system|eval\(|exec\(/);
    for (const field of [
      "host",
      "ep",
      "req",
      "rid",
      "providerKeyId",
      "accounts",
      "callerKeys",
      "provider",
    ]) {
      assert.doesNotMatch(script, new RegExp(`"${field}"`), field);
    }
    for (const field of [
      "t",
      "agent",
      "model",
      "in",
      "out",
      "cache_read",
      "cache_write",
      "cost",
      "status",
      "session",
      "kind",
    ]) {
      assert.match(script, new RegExp(`"${field}"`), field);
    }
  });
});

const LOCAL_CLAUDE = "11111111-0000-4000-8000-000000000001";
const LOCAL_AGY = "22222222-0000-4000-8000-000000000002";
const REMOTE_CLAUDE = "33333333-0000-4000-8000-000000000003";
const REMOTE_CODEX = "44444444-0000-4000-8000-000000000004";

/*
 * Four sessions, none with a transcript, so every token is the undated remainder
 * that the transcript path estimates at the session start:
 *   local Claude   1000 / 100     1100 on 2026-09-01   covered by gateway rows
 *   local Antigravity 500 / 50     550 on 2026-10-03   never read from a gateway
 *   src_gw Claude  2000 / 200     2200 on 2026-09-01   covered by gateway rows
 *   src_gw Codex     300 / 30      330 on 2026-10-04   no gateway rows
 *
 * Gateway rows:
 *   local claude  gw-claude-a  2026-10-01T10:00Z   100 / 10 / 1000 / 0   cost 0.50
 *   local claude  gw-claude-b  2026-10-01T07:30+08  200 / 20 /    0 / 50  cost 0.25
 *                 (= 2026-09-30T23:30Z: 30 Sep in UTC, 1 Oct at UTC+8)
 *   local claude  gw-claude-a  2026-10-01T10:30Z     5 /  1 /    0 / 0    cost 0, kind compact
 *   local agy     not reported from a gateway
 *   src_gw claude gw-claude-a  2026-10-02T10:00Z   400 / 40 /  400 / 0    cost 0.40
 *
 * Tokens by (source, provider): local claude 1116 + 270 = 1386, local agy 550,
 * src_gw claude 840, src_gw codex 330. TOTAL 3106, of which 880 estimated.
 * Cost: 0.50 + 0.25 on 30 Sep / 1 Oct UTC, + 0.40 on 2 Oct = 1.15.
 */
const R1 = Date.parse("2026-10-01T10:00:00Z");
const R2 = Date.parse("2026-09-30T23:30:00Z");
const R3 = Date.parse("2026-10-01T10:30:00Z");
const S1 = Date.parse("2026-10-02T10:00:00Z");

async function loadUsage() {
  calls = [];
  await gateway.syncGatewayUsage(dbModule, {
    source: "local",
    gateways: [3425],
    read: listing({
      3425: {
        all: [
          row(stamp(R1), "claude", "gw-claude-a", 100, 10, { cache_read: 1000, cost: 0.5 }),
          row("2026-10-01T07:30:00.123456+08:00", "claude", "gw-claude-b", 200, 20, {
            cache_write: 50,
            cost: 0.25,
          }),
          row(stamp(R3), "claude", "gw-claude-a", 5, 1, { kind: "compact" }),
          row(stamp(R3), "agy", "gemini-x", 99999, 999),
        ],
      },
    }),
  });
  await gateway.syncGatewayUsage(dbModule, {
    source: REMOTE,
    gateways: [3426],
    read: listing({
      3426: {
        all: [row(stamp(S1), "claude", "gw-claude-a", 400, 40, { cache_read: 400, cost: 0.4 })],
      },
    }),
  });
}

const total = (body) =>
  body.tokens.total_input +
  body.tokens.total_output +
  body.tokens.total_cache_read +
  body.tokens.total_cache_write;
const byProvider = (body) =>
  Object.fromEntries(
    [...new Set(body.tokens_by_model.map((m) => m.provider))].map((provider) => [
      provider,
      body.tokens_by_model
        .filter((m) => m.provider === provider)
        .reduce((sum, m) => sum + m.tokens, 0),
    ])
  );

let server;
let base;
const get = async (query) => {
  const response = await fetch(`${base}/api/${query}`);
  assert.equal(response.status, 200, query);
  return response.json();
};

describe("usage read from a gateway", () => {
  before(async () => {
    db.exec(`
      INSERT INTO sessions (id, provider, source, status, started_at, ended_at) VALUES
        ('${LOCAL_CLAUDE}', 'claude', 'local', 'completed', '2026-09-01T00:00:00Z', '2026-09-01T01:00:00Z'),
        ('${LOCAL_AGY}', 'agy', 'local', 'completed', '2026-10-03T00:00:00Z', '2026-10-03T01:00:00Z'),
        ('${REMOTE_CLAUDE}', 'claude', '${REMOTE}', 'completed', '2026-09-01T00:00:00Z', '2026-09-01T01:00:00Z'),
        ('${REMOTE_CODEX}', 'codex', '${REMOTE}', 'completed', '2026-10-04T00:00:00Z', '2026-10-04T01:00:00Z');
      INSERT INTO token_usage (session_id, model, input_tokens, output_tokens) VALUES
        ('${LOCAL_CLAUDE}', 'fx-none-claude', 1000, 100),
        ('${LOCAL_AGY}', 'fx-none-agy', 500, 50),
        ('${REMOTE_CLAUDE}', 'fx-none-remote', 2000, 200),
        ('${REMOTE_CODEX}', 'fx-none-codex', 300, 30);
    `);
    // Rows left by the tests above are not part of this picture.
    db.exec("DELETE FROM gateway_usage; DELETE FROM gateway_sync_state;");
    await loadUsage();
    server = await startServer(createApp(), 0);
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  });

  it("answers a covered pair from the gateway and the rest from transcripts", async () => {
    const body = await get("analytics?time_zone=UTC");
    assert.equal(total(body), 3106);
    assert.equal(body.estimated_tokens, 880);
    assert.deepEqual(byProvider(body), { claude: 2226, codex: 330, agy: 550 });
    assert.deepEqual(
      Object.fromEntries(
        body.tokens_by_model.map((m) => [
          `${m.provider}/${m.model}`,
          [
            m.input_tokens,
            m.output_tokens,
            m.cache_read_tokens,
            m.cache_write_tokens,
            m.estimated_tokens,
          ],
        ])
      ),
      {
        "claude/gw-claude-a": [505, 51, 1400, 0, 0],
        "claude/gw-claude-b": [200, 20, 0, 50, 0],
        "agy/fx-none-agy": [500, 50, 0, 0, 550],
        "codex/fx-none-codex": [300, 30, 0, 0, 330],
      }
    );
    // The sessions the gateway covers contribute nothing of their own.
    assert.equal(
      body.tokens_by_model.some(
        (m) => m.model.startsWith("fx-none-claude") || m.model.startsWith("fx-none-remote")
      ),
      false
    );
    assert.equal(body.total_cost, 1.15);
    assert.deepEqual(
      body.series.tokens.map((point) => [point.date, point.tokens, point.cost]),
      // 1 Sep holds only the sessions the gateway covers, so it has no point.
      [
        ["2026-09-30", 270, 0.25],
        ["2026-10-01", 1116, 0.5],
        ["2026-10-02", 840, 0.4],
        ["2026-10-03", 550, 0],
        ["2026-10-04", 330, 0],
      ]
    );
  });

  it("buckets gateway rows in the viewer's time zone like every other row", async () => {
    // UTC+8, as an older client sends it: 23:30Z of 30 Sep is 1 Oct there.
    const body = await get("analytics?tz_offset=-480");
    assert.deepEqual(
      body.series.tokens.map((point) => [point.date, point.tokens]),
      [
        ["2026-10-01", 1386],
        ["2026-10-02", 840],
        ["2026-10-03", 550],
        ["2026-10-04", 330],
      ]
    );
    assert.equal(total(body), 3106);
    // A time zone by name places the rows the same way.
    const named = await get("analytics?time_zone=Asia/Singapore");
    assert.deepEqual(
      named.series.tokens.map((point) => point.date),
      body.series.tokens.map((point) => point.date)
    );
  });

  it("narrows to sources and providers", async () => {
    const local = await get("analytics?time_zone=UTC&sources=local");
    assert.equal(total(local), 1386 + 550);
    assert.deepEqual(byProvider(local), { claude: 1386, agy: 550 });
    const claude = await get("analytics?time_zone=UTC&providers=claude");
    assert.equal(total(claude), 2226);
    assert.equal(claude.total_cost, 1.15);
    // A pair with no gateway rows is answered the way it always was.
    const agy = await get("analytics?time_zone=UTC&providers=agy");
    assert.equal(total(agy), 550);
    assert.equal(agy.gateway_usage.applies, false);
    assert.deepEqual(agy.gateway_usage.sources, []);
    const other = await get(`analytics?time_zone=UTC&sources=${REMOTE}`);
    assert.equal(total(other), 840 + 330);
  });

  it("says which sources come from a gateway and how fresh that is", async () => {
    const body = await get("analytics?time_zone=UTC");
    assert.equal(body.gateway_usage.applies, true);
    assert.equal(body.gateway_usage.stale, false);
    assert.deepEqual(
      body.gateway_usage.sources.map((s) => s.source).sort(),
      ["local", REMOTE].sort()
    );
    for (const source of body.gateway_usage.sources) {
      assert.equal(source.status, "ok");
      assert.equal(source.stale, false);
      assert.equal(source.error, null);
      assert.equal(source.gateways, 1);
      assert.ok(Math.abs(Date.parse(source.last_sync_at) - Date.now()) < 60_000);
    }
    // This machine has no name to show; a remote source shows its label, or
    // its id while it has none.
    const named = (result) =>
      Object.fromEntries(result.gateway_usage.sources.map((s) => [s.source, s.label]));
    assert.deepEqual(named(body), { local: null, [REMOTE]: REMOTE });
    db.prepare(
      `INSERT INTO remote_sources (id, label, host) VALUES ('${REMOTE}', 'Box', 'box@example.com')`
    ).run();
    try {
      assert.deepEqual(named(await get("analytics?time_zone=UTC")), {
        local: null,
        [REMOTE]: "Box",
      });
    } finally {
      db.prepare("DELETE FROM remote_sources WHERE id = ?").run(REMOTE);
    }
    // No read succeeded for a while, or the last one failed.
    db.prepare("UPDATE gateway_sync_state SET last_sync_at = ? WHERE source = 'local'").run(
      Date.now() - HOUR
    );
    const late = await get("analytics?time_zone=UTC&sources=local");
    assert.equal(late.gateway_usage.stale, true);
    assert.equal(late.gateway_usage.sources[0].stale, true);
    stmts.setGatewaySyncError.run("local", 3425, "connection refused");
    const failed = await get("analytics?time_zone=UTC&sources=local");
    assert.equal(failed.gateway_usage.sources[0].status, "error");
    assert.equal(failed.gateway_usage.sources[0].error, "connection refused");
    // The stored rows still answer: a late read is not a silent fallback.
    assert.equal(total(failed), 1386 + 550);
  });

  it("carries the gateway's own cost into the total cost endpoint", async () => {
    const body = await get("pricing/cost");
    assert.equal(body.total_cost, 1.15);
    const costOn = Object.fromEntries(body.daily_costs.map((day) => [day.date, day.cost]));
    assert.deepEqual(Object.fromEntries(Object.entries(costOn).filter(([, cost]) => cost > 0)), {
      "2026-09-30": 0.25,
      "2026-10-01": 0.5,
      "2026-10-02": 0.4,
    });
    const gatewayEntry = body.breakdown.find((entry) => entry.model === "gw-claude-b");
    assert.deepEqual(gatewayEntry, {
      provider: "claude",
      model: "gw-claude-b",
      speed: "standard",
      inference_geo: "global",
      service_tier: "standard",
      input_tokens: 200,
      output_tokens: 20,
      cache_read_tokens: 0,
      cache_write_tokens: 50,
      cache_write_1h_tokens: 0,
      web_search_requests: 0,
      web_fetch_requests: 0,
      code_execution_requests: 0,
      matched_rule: null,
      cost: 0.25,
    });
    // Gateway rows are priced by the gateway, so no rate card is missing for them.
    assert.deepEqual(
      body.unpriced_models.map((m) => m.model),
      ["fx-none-agy", "fx-none-codex"]
    );
  });

  it("is switched off with DASHBOARD_GATEWAY_USAGE=0", async () => {
    process.env.DASHBOARD_GATEWAY_USAGE = "0";
    try {
      const body = await get("analytics?time_zone=UTC");
      // Every session from its stored totals: 1100 + 550 + 2200 + 330.
      assert.equal(total(body), 4180);
      assert.equal(body.estimated_tokens, 4180);
      assert.equal(Object.hasOwn(body, "gateway_usage"), false);
      assert.equal((await get("pricing/cost")).total_cost, 0);
    } finally {
      delete process.env.DASHBOARD_GATEWAY_USAGE;
    }
    assert.equal(total(await get("analytics?time_zone=UTC")), 3106);
  });

  it("covers nothing while the table is missing", async () => {
    const bare = new (require("better-sqlite3"))(":memory:");
    bare.exec(`
      CREATE TABLE sessions (id TEXT PRIMARY KEY, provider TEXT, source TEXT, started_at TEXT, ended_at TEXT, updated_at TEXT, status TEXT, cwd TEXT, transcript_path TEXT, model TEXT);
      CREATE TABLE token_usage (session_id TEXT, model TEXT, speed TEXT, inference_geo TEXT, service_tier TEXT, context_size TEXT,
        input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER, cache_write_tokens INTEGER,
        cache_write_1h_tokens INTEGER, web_search_requests INTEGER, web_fetch_requests INTEGER, code_execution_requests INTEGER,
        baseline_input INTEGER, baseline_output INTEGER, baseline_cache_read INTEGER, baseline_cache_write INTEGER,
        baseline_cache_write_1h INTEGER, baseline_web_search INTEGER, baseline_web_fetch INTEGER, baseline_code_execution INTEGER);
      INSERT INTO sessions VALUES ('s1', 'claude', 'local', '2026-10-05T00:00:00Z', '2026-10-05T01:00:00Z', '', 'completed', NULL, NULL, NULL);
      INSERT INTO token_usage (session_id, model, input_tokens, output_tokens) VALUES ('s1', 'm', 100, 10);
    `);
    const rows = bare
      .prepare(
        "SELECT tu.*, s.provider, s.started_at, s.ended_at, s.updated_at, s.status, s.cwd, s.transcript_path, s.source, s.model AS session_model FROM token_usage tu JOIN sessions s ON s.id = tu.session_id"
      )
      .all();
    const projected = await scoped.projectTokenUsage(bare, rows, {
      gateway: true,
      sources: null,
      providers: null,
    });
    assert.equal(projected.length, 1);
    assert.equal(scoped.usageTokenTotal(projected[0]), 110);
    assert.deepEqual(gateway.gatewayCoverage(bare, null, null), new Set());
    bare.close();
  });
});

describe("the gateway's cost in place of the rate cards", () => {
  const rules = [
    {
      model_pattern: "gw-%",
      input_per_mtok: 1000,
      output_per_mtok: 1000,
      cache_read_per_mtok: 1000,
      cache_write_per_mtok: 1000,
      cache_write_1h_per_mtok: 1000,
    },
  ];
  const base = {
    speed: null,
    inference_geo: null,
    service_tier: null,
    context_size: null,
    cache_write_1h_tokens: 0,
    web_search_requests: 0,
    web_fetch_requests: 0,
    code_execution_requests: 0,
  };
  const metered = {
    ...base,
    provider: "claude",
    model: "gw-b",
    input_tokens: 200,
    output_tokens: 20,
    cache_read_tokens: 0,
    cache_write_tokens: 50,
    gateway: 1,
    gateway_cost: 0.25,
  };
  const transcript = {
    ...base,
    provider: "claude",
    model: "gw-b",
    input_tokens: 100,
    output_tokens: 10,
    cache_read_tokens: 1000,
    cache_write_tokens: 0,
  };

  it("bills a gateway row at its own cost and prices the rest", () => {
    assert.equal(calculateProviderCost([metered], rules, []).total_cost, 0.25);
    assert.equal(calculateProviderCost([transcript], rules, []).total_cost, 1.11);
    const mixed = calculateProviderCost([metered, transcript], rules, []);
    assert.equal(mixed.total_cost, 1.36);
    assert.deepEqual(
      mixed.breakdown.map((entry) => [entry.cost, entry.matched_rule, entry.input_tokens]),
      [
        [1.11, "gw-%", 100],
        [0.25, null, 200],
      ]
    );
    assert.deepEqual(mixed.unpriced_models, []);
  });

  it("leaves rows that are not from a gateway exactly as they were", () => {
    assert.deepEqual(
      calculateProviderCost([transcript], rules, []),
      calculateProviderCost([transcript], rules, [])
    );
    assert.equal(
      Object.hasOwn(calculateProviderCost([transcript], rules, []).breakdown[0], "provider"),
      false
    );
  });
});
