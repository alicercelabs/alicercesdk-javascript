import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";

import { AlicerceLabs, VERSION } from "../src/index";
import {
  AlicerceLabsError,
  ValidationError,
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
  StorageQuotaError,
  ServiceUnavailableError,
  ServerError,
  RateLimitError,
  ConnectionError,
  TimeoutError,
} from "../src/errors";
import { parseRetryAfter } from "../src/client";
import { TestServer, envelope, errorEnvelope } from "./helpers";

test("successful call unwraps data", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/8.8.8.8", envelope({ ip: "8.8.8.8", version: 4, scope: "public", routable: true }));

  const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url });
  const result = await client.ip.lookup("8.8.8.8");

  assert.deepEqual(result, { ip: "8.8.8.8", version: 4, scope: "public", routable: true });
  await srv.close();
});

test("sends bearer header", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/8.8.8.8", envelope({}));

  const client = new AlicerceLabs({ apiKey: "alk_abc123", apiBase: srv.url });
  await client.ip.lookup("8.8.8.8");

  assert.equal(srv.lastRequest?.headers["authorization"], "Bearer alk_abc123");
  await srv.close();
});

test("error status maps to typed exception", async () => {
  const cases: [number, new (...args: any[]) => Error][] = [
    [400, ValidationError],
    [401, AuthenticationError],
    [403, ForbiddenError],
    [404, NotFoundError],
    [413, StorageQuotaError],
    [500, ServerError],
    [503, ServiceUnavailableError],
    [418, AlicerceLabsError],
  ];
  for (const [status, ErrorClass] of cases) {
    const srv = await TestServer.start();
    srv.route("GET /api/v1/ip/8.8.8.8", errorEnvelope(status, "something went wrong"));

    const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url, maxRetries: 0 });
    await assert.rejects(() => client.ip.lookup("8.8.8.8"), (err: unknown) => {
      assert.ok(err instanceof ErrorClass, `expected ${ErrorClass.name}, got ${(err as Error).constructor.name}`);
      assert.equal((err as any).statusCode, status);
      assert.equal((err as Error).message, "something went wrong");
      return true;
    });
    await srv.close();
  }
});

test("rate limit error carries retryAfter", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/8.8.8.8", errorEnvelope(429, "rate limit exceeded", 60));

  const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url });
  await assert.rejects(() => client.ip.lookup("8.8.8.8"), (err: unknown) => {
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.retryAfter, 60);
    return true;
  });
  await srv.close();
});

test("falsy query params are dropped, not sent as literal values", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/01310100", envelope({}));

  const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url });
  await client.cep.get("01310100"); // ddd left undefined -> dropped, not sent as "ddd=undefined"

  assert.ok(!srv.lastRequest?.path.includes("ddd"));
  await srv.close();
});

test("503 carries retryAfter and is not retried when it asks for longer than maxRetryDelayMs", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/edgedb/db/query", errorEnvelope(503, "rate limiter indisponível", 30));

  const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url });
  await assert.rejects(() => client.edgedb.query("db", "SELECT 1"), (err: unknown) => {
    assert.ok(err instanceof ServiceUnavailableError);
    assert.equal(err.retryAfter, 30);
    return true;
  });
  assert.equal(srv.hits.get("POST /api/v1/edgedb/db/query"), 1);
  await srv.close();
});

test("GET is retried on 503 and succeeds", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/01310100", [
    { ...errorEnvelope(503, "indisponível"), headers: { "Retry-After": "0" } },
    envelope({ cep: "01310100" }),
  ]);

  const client = new AlicerceLabs({ apiBase: srv.url });
  const result = await client.cep.get("01310100");
  assert.equal(result.cep, "01310100");
  assert.equal(srv.hits.get("GET /api/v1/cep/01310100"), 2);
  await srv.close();
});

test("POST is not retried on 503", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/queue/q/push", [{ ...errorEnvelope(503, "x"), headers: { "Retry-After": "0" } }, envelope({})]);

  const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url });
  await assert.rejects(() => client.queue.push("q", "m"), ServiceUnavailableError);
  assert.equal(srv.hits.get("POST /api/v1/queue/q/push"), 1);
  await srv.close();
});

test("429 is retried on any method when Retry-After fits, up to maxRetries", async () => {
  const srv = await TestServer.start();
  const limited = { ...errorEnvelope(429, "limite"), headers: { "Retry-After": "0" } };
  srv.route("POST /api/v1/queue/q/push", [limited, limited, limited, envelope({})]);

  const client = new AlicerceLabs({ apiKey: "tok", apiBase: srv.url, maxRetries: 2 });
  await assert.rejects(() => client.queue.push("q", "m"), (err: unknown) => {
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.retryAfter, 0);
    return true;
  });
  assert.equal(srv.hits.get("POST /api/v1/queue/q/push"), 3);
  await srv.close();
});

test("Retry-After accepts an HTTP date", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  assert.equal(parseRetryAfter("Sat, 28 Nov 2026 12:00:30 GMT", now), 30);
  assert.equal(parseRetryAfter("Sat, 28 Nov 2026 11:00:00 GMT", now), 0);
  assert.equal(parseRetryAfter("120", now), 120);
  assert.equal(parseRetryAfter("lixo", now), undefined);
  assert.equal(parseRetryAfter(null, now), undefined);
});

test("connection failure throws ConnectionError", async () => {
  const srv = await TestServer.start();
  const url = srv.url;
  await srv.close();

  const client = new AlicerceLabs({ apiBase: url, maxRetries: 0 });
  await assert.rejects(() => client.cep.get("01310100"), (err: unknown) => {
    assert.ok(err instanceof ConnectionError);
    assert.ok(err instanceof AlicerceLabsError);
    assert.equal(err.statusCode, undefined);
    return true;
  });
});

test("timeout before the headers throws TimeoutError", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/01310100", { ...envelope({}), delayMs: 500 });

  const client = new AlicerceLabs({ apiBase: srv.url, timeoutMs: 50 });
  await assert.rejects(() => client.cep.get("01310100"), TimeoutError);
  // Timeouts are not retried, or one call could take (maxRetries+1) x timeoutMs.
  assert.equal(srv.hits.get("GET /api/v1/cep/01310100"), 1);
  await srv.close();
});

test("timeout also covers a body that never finishes", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/templating/invoice", { status: 200, body: "%PDF-1.4", contentType: "application/pdf", stallBody: true });

  const client = new AlicerceLabs({ apiBase: srv.url, timeoutMs: 100 });
  const invoice = { issuer: { name: "a" }, recipient: { name: "b" }, items: [{ description: "x", quantity: 1, unit_price: 1 }] };
  await assert.rejects(() => client.templating.invoice(invoice), TimeoutError);
  await srv.close();
});

test("2xx with a body that isn't JSON throws AlicerceLabsError, not SyntaxError", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/01310100", { status: 200, body: "<html>proxy</html>", contentType: "text/html" });

  const client = new AlicerceLabs({ apiBase: srv.url });
  await assert.rejects(() => client.cep.get("01310100"), (err: unknown) => {
    assert.ok(err instanceof AlicerceLabsError);
    assert.equal(err.statusCode, 200);
    return true;
  });
  await srv.close();
});

test("constructor accepts the API key as a string", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/8.8.8.8", envelope({}));

  const client = new AlicerceLabs("alk_string");
  assert.equal(client.apiKey, "alk_string");
  client.client.apiBase = srv.url;
  await client.ip.lookup("8.8.8.8");
  assert.equal(srv.lastRequest?.headers["authorization"], "Bearer alk_string");
  await srv.close();
});

test("the API key doesn't show up when the client is printed", () => {
  const client = new AlicerceLabs({ apiKey: "alk_segredo123" });
  assert.ok(!inspect(client, { depth: 10, showHidden: true }).includes("alk_segredo123"));
  assert.ok(!JSON.stringify(client.client).includes("alk_segredo123"));
  assert.equal(client.apiKey, "alk_segredo123");
});

test("sends a User-Agent with the SDK version, plus appInfo", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/8.8.8.8", envelope({}));

  const client = new AlicerceLabs({ apiBase: srv.url, appInfo: "minha-app/1.2" });
  await client.ip.lookup("8.8.8.8");
  const ua = String(srv.lastRequest?.headers["user-agent"]);
  assert.ok(ua.startsWith(`alicercelabs-js/${VERSION} (node ${process.version};`), ua);
  assert.ok(ua.endsWith(" minha-app/1.2"), ua);
  await srv.close();
});

test("VERSION matches package.json", () => {
  const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8"));
  assert.equal(VERSION, pkg.version);
});

test("no Authorization header without a key", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/01310100", envelope({}));

  await new AlicerceLabs({ apiBase: srv.url }).cep.get("01310100");
  assert.equal(srv.lastRequest?.headers["authorization"], undefined);
  await srv.close();
});
