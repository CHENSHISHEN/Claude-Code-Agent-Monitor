/**
 * @file security.test.js
 * @description Tests the network-exposure hardening (GHSA-gr74-4xfh-6jw9):
 * loopback-by-default bind, Host-header allowlist (anti DNS-rebinding),
 * loopback-only CORS, and the optional bearer-token gate on /api/* + WebSocket.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */
const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const sec = require("../lib/security");
const { initWebSocket, closeWebSocket } = require("../websocket");

const ENV_KEYS = [
  "DASHBOARD_HOST",
  "DASHBOARD_ALLOWED_HOSTS",
  "DASHBOARD_ALLOWED_ORIGINS",
  "DASHBOARD_TOKEN",
  "DASHBOARD_TOKEN_FILE",
  "DASHBOARD_HOOK_TOKEN",
  "DASHBOARD_HOOK_TOKEN_FILE",
  "POD_IP",
];
afterEach(() => {
  for (const k of ENV_KEYS) delete process.env[k];
});

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
}

describe("resolveHost", () => {
  it("defaults to loopback (127.0.0.1)", () => {
    assert.equal(sec.resolveHost(), "127.0.0.1");
  });
  it("honors an explicit DASHBOARD_HOST opt-in", () => {
    process.env.DASHBOARD_HOST = "0.0.0.0";
    assert.equal(sec.resolveHost(), "0.0.0.0");
    assert.equal(sec.isLoopbackHostname("0.0.0.0"), true); // treated as loopback-equiv for Host checks
  });
});

describe("Host allowlist (DNS-rebinding defense)", () => {
  it("allows loopback Host headers", () => {
    assert.equal(sec.isHostAllowed("localhost:4820"), true);
    assert.equal(sec.isHostAllowed("127.0.0.1:4820"), true);
    assert.equal(sec.isHostAllowed("[::1]:4820"), true);
    assert.equal(sec.isHostAllowed(""), true); // missing Host (HTTP/1.0 / local tooling)
  });
  it("rejects a rebound attacker Host", () => {
    assert.equal(sec.isHostAllowed("evil.example"), false);
    assert.equal(sec.isHostAllowed("attacker.example:4820"), false);
  });
  it("permits operator-allowlisted hostnames", () => {
    process.env.DASHBOARD_ALLOWED_HOSTS = "dash.internal, 192.168.1.50";
    assert.equal(sec.isHostAllowed("dash.internal:4820"), true);
    assert.equal(sec.isHostAllowed("192.168.1.50:4820"), true);
    assert.equal(sec.isHostAllowed("evil.example"), false);
  });
  it("permits the Kubernetes downward-API pod IP", () => {
    process.env.POD_IP = "10.42.1.23";
    assert.equal(sec.isHostAllowed("10.42.1.23:4820"), true);
    assert.equal(sec.isHostAllowed("10.42.1.24:4820"), false);
  });
  it("hostGuard middleware 403s a disallowed Host", () => {
    const res = mockRes();
    let nexted = false;
    sec.hostGuard({ headers: { host: "evil.example" } }, res, () => (nexted = true));
    assert.equal(nexted, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.error.code, "EBADHOST");
  });
  it("hostGuard middleware allows loopback", () => {
    let nexted = false;
    sec.hostGuard({ headers: { host: "localhost:4820" } }, mockRes(), () => (nexted = true));
    assert.equal(nexted, true);
  });
});

describe("CORS", () => {
  const allowed = (origin) =>
    new Promise((resolve) =>
      sec.corsOptions({ headers: { host: "127.0.0.1:4820", origin } }, (_e, options) =>
        resolve(options.origin)
      )
    );

  it("does not emit CORS headers for non-browser requests", async () => {
    assert.equal(await allowed(undefined), false);
  });
  it("allows the exact origin of the request", async () => {
    assert.equal(await allowed("http://127.0.0.1:4820"), true);
  });
  it("refuses cross-origin pages", async () => {
    assert.equal(await allowed("http://127.0.0.1:5173"), false);
    assert.equal(await allowed("https://evil.example"), false);
  });
});

describe("browser origin policy", () => {
  const allowed = (headers, socket) =>
    sec.isBrowserOriginAllowed({ headers: { host: "localhost:4820", ...headers }, socket });

  it("allows exact direct HTTP, direct TLS, IPv6 and Vite origins", () => {
    assert.equal(allowed({ origin: "http://localhost:4820" }), true);
    assert.equal(
      allowed({ host: "local.example", origin: "https://local.example" }, { encrypted: true }),
      true
    );
    assert.equal(allowed({ host: "[::1]:4820", origin: "http://[::1]:4820" }), true);
    assert.equal(allowed({ host: "localhost:5173", origin: "http://localhost:5173" }), true);
  });

  it("requires an exact configured origin through a TLS-terminating proxy", () => {
    const request = {
      host: "dashboard.example",
      origin: "https://dashboard.example",
      "x-forwarded-proto": "https",
    };
    process.env.DASHBOARD_ALLOWED_HOSTS = "dashboard.example";
    assert.equal(allowed(request), false);
    process.env.DASHBOARD_ALLOWED_ORIGINS = "https://dashboard.example";
    assert.equal(allowed(request), true);
    assert.equal(allowed({ ...request, origin: "https://dashboard.example:8443" }), false);
  });

  it("checks Origin first and falls back to a full Referer URL", () => {
    const referer = "http://localhost:4820/settings?tab=danger";
    assert.equal(allowed({ referer }), true);
    assert.equal(allowed({ referer, origin: "null" }), false);
    assert.equal(allowed({ origin: "http://localhost:4820/path", referer }), false);
    assert.equal(allowed({ referer: "http://localhost:3173/settings" }), false);
  });

  it("preserves non-browser clients and checks browser metadata without source headers", () => {
    assert.equal(allowed({}), true);
    assert.equal(allowed({ "sec-fetch-site": "same-origin" }), true);
    assert.equal(allowed({ "sec-fetch-site": "cross-site" }), false);
    assert.equal(allowed({ "sec-fetch-site": "same-site" }), false);
  });

  it("rejects untrusted writes at the middleware boundary", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const res = mockRes();
      sec.writeOriginGuard(
        { method, headers: { host: "localhost:4820", origin: "http://localhost:3173" } },
        res,
        () => assert.fail("untrusted write reached the route")
      );
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.error.code, "EBADORIGIN");
    }
  });

  it("checks the origin and token independently before a WebSocket upgrade", () => {
    process.env.DASHBOARD_TOKEN = "test-token";
    const gateway = initWebSocket(http.createServer());
    try {
      const decide = (origin, token) => {
        const headers = { host: "localhost:4820", origin, "x-dashboard-token": token };
        let result;
        gateway.options.verifyClient({ req: { headers } }, (...args) => (result = args));
        return result.slice(0, 2);
      };
      assert.deepEqual(decide("http://localhost:5173", "test-token"), [false, 403]);
      assert.deepEqual(decide("http://localhost:4820"), [false, 401]);
      assert.deepEqual(decide("http://localhost:4820", "test-token"), [true]);
      assert.deepEqual(decide(undefined, "test-token"), [true]);
    } finally {
      closeWebSocket();
    }
  });
});

describe("token gate (optional, opt-in)", () => {
  it("is a no-op when DASHBOARD_TOKEN is unset (default)", () => {
    let nexted = false;
    sec.tokenGuard({ path: "/stats", headers: {}, query: {} }, mockRes(), () => (nexted = true));
    assert.equal(nexted, true);
  });

  it("rejects a missing/invalid token when configured", () => {
    process.env.DASHBOARD_TOKEN = "s3cret";
    const res = mockRes();
    let nexted = false;
    sec.tokenGuard({ path: "/stats", headers: {}, query: {} }, res, () => (nexted = true));
    assert.equal(nexted, false);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.error.code, "EUNAUTHORIZED");

    const res2 = mockRes();
    sec.tokenGuard(
      { path: "/stats", headers: { "x-dashboard-token": "wrong" }, query: {} },
      res2,
      () => {}
    );
    assert.equal(res2.statusCode, 401);
  });

  it("accepts a correct token via header, bearer, or query", () => {
    process.env.DASHBOARD_TOKEN = "s3cret";
    const ok = (req) => {
      let nexted = false;
      sec.tokenGuard(req, mockRes(), () => (nexted = true));
      return nexted;
    };
    assert.equal(
      ok({ path: "/stats", headers: { "x-dashboard-token": "s3cret" }, query: {} }),
      true
    );
    assert.equal(
      ok({ path: "/stats", headers: { authorization: "Bearer s3cret" }, query: {} }),
      true
    );
    assert.equal(ok({ path: "/stats", headers: {}, query: { token: "s3cret" } }), true);
  });

  it("loads the dashboard token from a mounted secret file", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "ccam-dashboard-token-"));
    try {
      const tokenPath = path.join(directory, "token");
      fs.writeFileSync(tokenPath, "file-secret\n");
      process.env.DASHBOARD_TOKEN_FILE = tokenPath;
      assert.equal(sec.getDashboardToken(), "file-secret");
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("exempts health, docs, and local hook ingestion even when a token is set", () => {
    process.env.DASHBOARD_TOKEN = "s3cret";
    const ok = (path) => {
      let nexted = false;
      sec.tokenGuard({ path, headers: {}, query: {} }, mockRes(), () => (nexted = true));
      return nexted;
    };
    assert.equal(ok("/health"), true);
    assert.equal(ok("/openapi.json"), true);
    assert.equal(ok("/hooks/event"), true);
    assert.equal(ok("/sessions/abc"), false); // still gated
  });
});

describe("hook token gate", () => {
  it("is a no-op when no dedicated hook token is configured", () => {
    let nexted = false;
    sec.hookGuard({ headers: {}, query: {} }, mockRes(), () => (nexted = true));
    assert.equal(nexted, true);
  });

  it("requires the dedicated hook token when configured", () => {
    process.env.DASHBOARD_HOOK_TOKEN = "hook-secret";
    const denied = mockRes();
    sec.hookGuard({ headers: {}, query: {} }, denied, () => {});
    assert.equal(denied.statusCode, 401);

    let nexted = false;
    sec.hookGuard(
      { headers: { "x-ccam-hook-token": "hook-secret" }, query: {} },
      mockRes(),
      () => (nexted = true)
    );
    assert.equal(nexted, true);
  });
});

describe("WebSocket auth", () => {
  it("allows any upgrade when no token is configured", () => {
    assert.equal(sec.isWebSocketAuthorized({ url: "/ws", headers: {} }), true);
  });
  it("requires a matching ?token= when configured", () => {
    process.env.DASHBOARD_TOKEN = "s3cret";
    assert.equal(sec.isWebSocketAuthorized({ url: "/ws?token=s3cret", headers: {} }), true);
    assert.equal(sec.isWebSocketAuthorized({ url: "/ws?token=nope", headers: {} }), false);
    assert.equal(sec.isWebSocketAuthorized({ url: "/ws", headers: {} }), false);
    assert.equal(
      sec.isWebSocketAuthorized({ url: "/ws", headers: { "x-dashboard-token": "s3cret" } }),
      true
    );
  });
});
