import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  ASSETS: {
    fetch: async (request) => new Response(`asset:${new URL(request.url).pathname}`),
  },
};

test("sends visitors without a licensed session to the login page", async () => {
  const response = await worker.fetch(new Request("https://app.example/"), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://app.example/login.html");
});

test("serves the login form without requiring a session", async () => {
  const response = await worker.fetch(new Request("https://app.example/login.html"), env);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "asset:/login.html");
});

test("refuses cross-origin authentication requests", async () => {
  const response = await worker.fetch(new Request("https://app.example/api/login", {
    method: "POST",
    headers: { origin: "https://attacker.example", "content-type": "application/json" },
    body: JSON.stringify({ email: "buyer@example.com", password: "example-password" }),
  }), env);
  assert.equal(response.status, 403);
});

test("serves app assets only after the access RPC grants entitlement", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url) => {
    assert.match(String(url), /\/rest\/v1\/rpc\/has_access$/);
    return Response.json(true);
  };

  const response = await worker.fetch(new Request("https://app.example/index.html", {
    headers: { cookie: "access_token=valid-token" },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(await response.text(), "asset:/index.html");
});

test("rejects a signed-in account without an entitlement", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => Response.json(false);

  const response = await worker.fetch(new Request("https://app.example/index.html", {
    headers: { cookie: "access_token=valid-token" },
  }), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://app.example/login.html");
});
