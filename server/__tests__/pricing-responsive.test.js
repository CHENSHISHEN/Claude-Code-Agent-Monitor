/**
 * @file Verifies cost HTTP reads preserve scoped accounting and remain outside
 * the HTTP thread during slow real SQL; worker failures reach Express unchanged.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
const { it, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { once } = require("node:events");
const { zstdCompressSync } = require("node:zlib");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-cost-responsive-"));
process.env.NODE_ENV = "test";
process.env.CLAUDE_HOME = path.join(root, "claude");
process.env.DASHBOARD_CODEX_HOME = path.join(root, "codex");
process.env.DASHBOARD_CURSOR_HOME = path.join(root, "cursor");
process.env.DASHBOARD_DATA_DIR = path.join(root, "data");
process.env.DASHBOARD_DB_PATH = path.join(root, "test.db");
process.env.DASHBOARD_REMOTE_SYNC_MS = "0";
process.env.DASHBOARD_LIVENESS_PROBE = "0";
const { ReadonlyQuery } = require("../lib/readonly-query");
const { createApp, startServer } = require("../index");
const { db } = require("../db");
after(() => {
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
});

it("cost reads preserve provider/source scopes, baselines, missing-rate coverage and local dates", async () => {
  db.exec(`INSERT INTO sessions(id,name,provider,source,started_at) VALUES
    ('local','local','claude','local','2026-08-31T23:30:00Z'),
    ('box','box','codex','src_box','2026-09-01T12:00:00Z');
    INSERT INTO model_pricing(model_pattern,display_name,input_per_mtok,output_per_mtok,
      intro_output_per_mtok,intro_until) VALUES ('test-claude','test',2,10,5,'2026-08-31');
    INSERT INTO gpt_model_pricing(model_pattern,display_name,short_input_per_mtok,short_output_per_mtok)
      VALUES('test-codex','test',3,20);
    INSERT INTO token_usage(session_id,model,input_tokens,output_tokens,baseline_output) VALUES
      ('local','test-claude',1000000,1000000,1000000),
      ('box','test-codex',1000000,1000000,0),
      ('box','unpriced-fixture',0,20,0);`);
  const server = await startServer(createApp(), 0);
  const base = `http://127.0.0.1:${server.address().port}/api/pricing/cost`;
  try {
    for (const [query, expected] of [
      ["", 35],
      ["?sources=local", 12],
      ["?providers=codex", 23],
      ["?sources=local&providers=codex", 0],
      ["?sources=local,src_box&providers=claude,codex", 35],
      ["?sources=local&tz_offset=-120", 22],
    ]) {
      const res = await fetch(base + query);
      assert.equal(res.status, 200);
      const row = await res.json();
      assert.equal(row.total_cost, expected);
      assert.equal(
        Math.round(row.daily_costs.reduce((sum, d) => sum + d.cost, 0) * 10000) / 10000,
        expected
      );
      assert.equal(
        row.unpriced_models.length,
        query.includes("sources=local") && !query.includes("src_box") ? 0 : 1
      );
    }
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});

it(
  "health responds while real cost SQL is busy and later SQL errors are reported",
  { timeout: 30000 },
  async () => {
    const original = ReadonlyQuery.prototype.read;
    let signalStarted,
      fail = false;
    const started = new Promise((resolve) => {
      signalStarted = resolve;
    });
    ReadonlyQuery.prototype.read = function (query, generation) {
      if (query.op !== "cost") return original.call(this, query, generation);
      this.once("started", signalStarted);
      const sql = fail
        ? "SELECT * FROM missing_cost_table"
        : `SELECT * FROM (WITH RECURSIVE n(x) AS
      (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<5000000),
      pause AS MATERIALIZED (SELECT MAX(x) AS done FROM n)
      SELECT daily.* FROM (${query.sql}) daily CROSS JOIN pause WHERE pause.done=5000000)`;
      return original.call(this, { ...query, sql }, generation);
    };
    const server = await startServer(createApp(), 0);
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      let done = false;
      const cost = fetch(base + "/api/pricing/cost").then(async (res) => {
        assert.equal(res.status, 200);
        const row = await res.json();
        done = true;
        return row;
      });
      await started;
      assert.equal((await fetch(base + "/api/health")).status, 200);
      assert.equal(done, false, "health must not wait for cost SQL");
      assert.equal((await cost).total_cost, 35);
      fail = true;
      const failed = await fetch(base + "/api/pricing/cost");
      assert.equal(failed.status, 500);
      assert.deepEqual(await failed.json(), {
        error: { code: "INTERNAL_ERROR", message: "Internal server error" },
      });
    } finally {
      ReadonlyQuery.prototype.read = original;
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  }
);

it("uses recorded calls across midnight and reports only the undated remainder as estimated", async () => {
  const claudePath = path.join(root, "claude-timed.jsonl");
  const codexPath = path.join(root, "codex-timed.jsonl");
  const assistant = (timestamp, id, input, output) => ({
    timestamp,
    type: "assistant",
    message: {
      id,
      model: "test-claude",
      usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: 5 },
    },
  });
  const tokenCount = (timestamp, input, output) => ({
    timestamp,
    type: "event_msg",
    payload: {
      type: "token_count",
      info: {
        total_token_usage: {
          input_tokens: input,
          output_tokens: output,
          reasoning_output_tokens: 3,
        },
      },
    },
  });
  const write = (file, rows) =>
    fs.writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
  write(claudePath, [
    assistant("2026-11-29T15:59:59Z", "before", 40, 1),
    assistant("2026-11-29T16:00:01Z", "before", 40, 10),
    assistant("2026-11-29T17:00:00Z", "after", 60, 20),
  ]);
  write(codexPath, [
    { type: "turn_context", payload: { model: "test-codex" } },
    tokenCount("2026-11-29T15:59:00Z", 100, 10),
    {
      type: "response_item",
      payload: { type: "function_call_output", output: "x".repeat(3 * 1024 * 1024) },
    },
    tokenCount("2026-11-29T17:00:00Z", 200, 30),
    tokenCount("2026-11-29T17:01:00Z", 200, 30),
  ]);
  const session =
    db.prepare(`INSERT INTO sessions(id,name,provider,source,started_at,transcript_path)
    VALUES (?, ?, ?, 'test_times', '2026-11-29T10:00:00Z', ?)`);
  session.run("timed-claude", "Claude", "claude", claudePath);
  session.run("timed-codex", "Codex", "codex", codexPath);
  session.run("timed-cursor", "Cursor", "cursor", null);
  db.exec(`INSERT INTO token_usage(session_id,model,input_tokens,output_tokens,cache_read_tokens,baseline_input) VALUES
    ('timed-claude','test-claude',100,30,10,25),
    ('timed-codex','test-codex',200,30,0,0),
    ('timed-cursor','test-cursor',45,2,6,0);
    INSERT INTO cursor_turn_usage(generation_id,session_id,model,input_tokens,output_tokens,cache_read_tokens)
      VALUES ('cursor-timed-turn','timed-cursor','test-cursor',45,2,6);
    INSERT INTO events(session_id,event_type,data,created_at) VALUES
      ('timed-cursor','afterAgentResponse','{"generation_id":"cursor-timed-turn"}','2026-11-29T17:02:00Z'),
      ('timed-cursor','Stop','{"generation_id":"cursor-timed-turn"}','2026-11-29T17:03:00Z');`);
  const server = await startServer(createApp(), 0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const scope = "sources=test_times&time_zone=Asia%2FSingapore";
  const today = `${scope}&from=2026-11-29T16:00:00Z&to=2026-11-30T16:00:00Z`;
  try {
    const [analytics, cost, history] = await Promise.all([
      fetch(`${base}/analytics?${today}`).then((response) => response.json()),
      fetch(`${base}/pricing/cost?${today}`).then((response) => response.json()),
      fetch(`${base}/analytics?${scope}`).then((response) => response.json()),
    ]);
    assert.deepEqual(analytics.tokens, {
      total_input: 205,
      total_output: 42,
      total_cache_read: 11,
      total_cache_write: 0,
    });
    assert.deepEqual(analytics.daily_tokens, [
      { date: "2026-11-30", tokens: 258, estimated_tokens: 0 },
    ]);
    assert.deepEqual(
      analytics.tokens_by_model.map((row) => row.tokens),
      [120, 85, 53]
    );
    assert.equal(analytics.total_cost, cost.total_cost);
    assert.equal(cost.daily_costs[0].date, "2026-11-30");
    assert.equal(history.estimated_tokens, 25);
    assert.deepEqual(
      history.daily_tokens.map((row) => row.estimated_tokens),
      [25, 0]
    );
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
    db.exec("DELETE FROM sessions WHERE source = 'test_times'");
  }
});

it("includes older compressed Codex usage once across active and archived rollout folders", async () => {
  const home = process.env.DASHBOARD_CODEX_HOME;
  const active = path.join(home, "sessions", "2026", "03", "10");
  const archived = path.join(home, "archived_sessions");
  fs.mkdirSync(active, { recursive: true });
  fs.mkdirSync(archived, { recursive: true });
  const filename = (n) =>
    `rollout-2026-03-10T12-00-00-01900000-0000-7000-8000-00000000000${n}.jsonl.zst`;
  const records = [
    { type: "turn_context", payload: { model: "test-codex" } },
    {
      type: "event_msg",
      timestamp: "2026-03-10T12:01:00Z",
      payload: {
        type: "token_count",
        info: { total_token_usage: { input_tokens: 1000, output_tokens: 150 } },
      },
    },
    {
      type: "event_msg",
      timestamp: "2026-03-10T12:02:00Z",
      payload: {
        type: "token_count",
        info: {
          total_token_usage: { input_tokens: 20000, output_tokens: 450 },
          last_token_usage: { input_tokens: 0, output_tokens: 0 },
        },
      },
    },
  ];
  const payload = zstdCompressSync(
    Buffer.from(records.map((row) => JSON.stringify(row)).join("\n") + "\n")
  );
  fs.writeFileSync(path.join(active, filename(1)), payload);
  fs.writeFileSync(path.join(archived, filename(1)), payload);
  fs.writeFileSync(path.join(archived, filename(2)), payload);
  const fork = [
    { type: "session_meta", payload: { forked_from_id: "01900000-0000-7000-8000-000000000001" } },
    records[0],
    { ...records[1], timestamp: "2026-03-10T12:03:00Z" },
    {
      type: "event_msg",
      timestamp: "2026-03-10T12:04:00Z",
      payload: {
        type: "token_count",
        info: {
          total_token_usage: { input_tokens: 1200, output_tokens: 250 },
          last_token_usage: { input_tokens: 200, output_tokens: 100 },
        },
      },
    },
  ];
  fs.writeFileSync(
    path.join(archived, filename(3)),
    zstdCompressSync(Buffer.from(fork.map((row) => JSON.stringify(row)).join("\n") + "\n"))
  );
  const ownedId = "01900000-0000-7000-8000-000000000002";
  db.prepare(
    "INSERT INTO sessions(id,name,provider,started_at) VALUES (?, 'Imported Codex', 'codex', '2026-03-10T12:00:00Z')"
  ).run(ownedId);
  db.prepare(
    "INSERT INTO token_usage(session_id,model,input_tokens,output_tokens) VALUES (?, 'test-codex', 1000, 150)"
  ).run(ownedId);
  const server = await startServer(createApp(), 0);
  const request = (route, query) =>
    fetch(`http://127.0.0.1:${server.address().port}/api/${route}?${query}`).then((response) =>
      response.json()
    );
  const range = "from=2026-03-10T00:00:00Z&to=2026-03-11T00:00:00Z&time_zone=UTC";
  try {
    const [local, remote, claude, costs] = await Promise.all([
      request("analytics", `${range}&sources=local&providers=codex`),
      request("analytics", `${range}&sources=src_box`),
      request("analytics", `${range}&providers=claude`),
      request("pricing/cost", `${range}&sources=local&providers=codex`),
    ]);
    assert.deepEqual(local.daily_tokens, [
      { date: "2026-03-10", tokens: 2600, estimated_tokens: 0 },
    ]);
    assert.equal(costs.total_cost, local.total_cost);
    assert.deepEqual(remote.daily_tokens, []);
    assert.deepEqual(claude.daily_tokens, []);
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
    fs.rmSync(active, { recursive: true, force: true });
    fs.rmSync(archived, { recursive: true, force: true });
    db.prepare("DELETE FROM sessions WHERE id = ?").run(ownedId);
  }
});

it("analytics uses actual call-time hour, day, week and month buckets with stable totals", async () => {
  const transcript = path.join(root, "grain.jsonl");
  fs.writeFileSync(
    transcript,
    [1, 2]
      .map((hour) =>
        JSON.stringify({
          type: "assistant",
          timestamp: `2026-11-29T0${hour}:00:00Z`,
          message: {
            id: `grain-${hour}`,
            model: "test-claude",
            usage: { input_tokens: hour * 10, output_tokens: 0 },
          },
        })
      )
      .join("\n") + "\n"
  );
  db.prepare(
    "INSERT INTO sessions(id,name,provider,source,started_at,transcript_path) VALUES('grain','grain','claude','grain-source','2026-11-29T00:00:00Z',?)"
  ).run(transcript);
  db.exec(
    "INSERT INTO token_usage(session_id,model,input_tokens,output_tokens) VALUES('grain','test-claude',30,0)"
  );
  const server = await startServer(createApp(), 0);
  const base = `http://127.0.0.1:${server.address().port}/api/analytics?sources=grain-source&tz_offset=0&time_zone=UTC`;
  try {
    for (const [grain, dates] of [
      ["hour", ["2026-11-29T01:00", "2026-11-29T02:00"]],
      ["day", ["2026-11-29"]],
      ["week", ["2026-11-23"]],
      ["month", ["2026-11"]],
    ]) {
      const response = await fetch(`${base}&granularity=${grain}`);
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.series.granularity, grain);
      for (const point of data.series.tokens) {
        assert.equal(
          point.breakdown.reduce((sum, row) => sum + row.tokens, 0),
          point.tokens
        );
        for (const row of point.breakdown)
          assert.equal(
            row.input_tokens + row.output_tokens + row.cache_read_tokens + row.cache_write_tokens,
            row.tokens
          );
      }
      assert.equal(
        data.tokens_by_model.reduce((sum, row) => sum + row.tokens, 0),
        30
      );
      assert.equal(
        data.daily_token_breakdown.reduce((sum, row) => sum + row.tokens, 0),
        30
      );
      assert.deepEqual(
        data.series.tokens.map((point) => point.date),
        dates
      );
      assert.equal(
        data.series.tokens.reduce((sum, point) => sum + point.tokens, 0),
        30
      );
      assert.deepEqual(data.daily_tokens, [
        { date: "2026-11-29", tokens: 30, estimated_tokens: 0 },
      ]);
      if (grain === "hour")
        assert.deepEqual(
          data.series.tokens.map((point) => point.tokens),
          [10, 20]
        );
    }
    assert.equal((await fetch(`${base}&granularity=invalid`)).status, 400);
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});
