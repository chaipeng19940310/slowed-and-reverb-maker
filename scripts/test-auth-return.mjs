// Build-runnable tests for the sign-in return flow (owner request orq_r1y1tgig94).
//
// A signed-out visitor who asks for checkout or the billing portal is sent
// home by backend/api.mjs with /?auth=required&returnTo=<the api path>. These
// tests prove the whole loop on the real modules, no mocking of the product
// code:
//   1. signed-out /api/pay/checkout?plan=pro → home with auth=required, and
//      GET /api/auth/google/start — owned by lib/shipsite-auth.mjs, the
//      platform unified sign-in module mounted in worker.mjs before the
//      site's handleApi — carries that returnTo into the broker trip and
//      stores it in shipsite_auth_attempts;
//   2. the same for the billing portal;
//   3. an external (evil) returnTo is refused by the frontend helper and by
//      safeSiteDestination in the auth module, which stores origin+"/";
//   4. a plain home visit triggers no sign-in redirect.
// The Google trip itself happens on the owner's bridge Worker: this site only
// ever sees the broker's signed shipsite_assertion callback, forged here with
// the test broker key below (a fake test value, never a real secret).
// The former per-site oauth_states/sarm_browser flow no longer exists: state
// storage, single-use consumption and proof-cookie binding now live in the
// platform module, and a failed attempt INSERT throws before any redirect to
// the broker, so the old silent-trip-to-Google failure cannot recur.

import test from "node:test";
import assert from "node:assert/strict";
import { handleApi } from "../backend/api.mjs";
import { handleShipsiteAuth } from "../lib/shipsite-auth.mjs";
import { safeReturnTo, authReturnAction, withoutAuthParams, failureActionWithStoredReturnTo } from "../lib/auth-return.mjs";

const ORIGIN = "https://site.test";
const BROKER_URL = "https://bridge.test/start";
const BROKER_KEY = "test-broker-key-0123456789abcdef-0123456789abcdef";

// A minimal D1 stand-in that keeps real rows for the tables the auth module
// writes: shipsite_auth_attempts (start stores, callback consumes),
// shipsite_auth_identities and shipsite_sessions (callback inserts).
// `failAttemptInserts` makes the first N attempt INSERTs throw, like a
// transient D1 outage.
function stubDb(failAttemptInserts = 0) {
  const attempts = [];
  const identities = [];
  const sessions = [];
  const writes = [];
  let failuresLeft = failAttemptInserts;
  const SESSION_SCHEMA = [
    { name: "id", type: "TEXT", pk: 1, notnull: 0, dflt_value: null },
    { name: "token_hash", type: "TEXT", pk: 0, notnull: 0, dflt_value: null },
    { name: "user_sub", type: "TEXT", pk: 0, notnull: 0, dflt_value: null },
    { name: "user_email", type: "TEXT", pk: 0, notnull: 0, dflt_value: null },
    { name: "expires_at", type: "TEXT", pk: 0, notnull: 0, dflt_value: null },
  ];
  const db = {
    writes, attempts, identities, sessions,
    prepare(sql) {
      const statement = {
        args: [],
        bind(...args) { statement.args = args; writes.push({ sql, args }); return statement; },
        run: async () => {
          if (/INSERT INTO shipsite_auth_attempts/.test(sql)) {
            if (failuresLeft > 0) { failuresLeft--; throw new Error("d1 unavailable"); }
            attempts.push({ state_hash: statement.args[0], proof_hash: statement.args[1], return_to: statement.args[2], expires_at_ms: statement.args[3], used_at_ms: null });
            return { success: true };
          }
          if (/INSERT INTO shipsite_auth_identities/.test(sql)) {
            identities.push({ sub: statement.args[0], email: statement.args[1], user_sub: statement.args[2] });
            return { success: true };
          }
          if (/INSERT INTO shipsite_sessions/.test(sql)) {
            sessions.push({ sql, args: [...statement.args] });
            return { success: true };
          }
          if (/UPDATE shipsite_auth_attempts/.test(sql)) {
            const row = attempts.find((r) => r.state_hash === statement.args[1] && !r.used_at_ms && r.expires_at_ms > Date.now());
            if (row) { row.used_at_ms = statement.args[0]; return { success: true, meta: { changes: 1 } }; }
            return { success: true, meta: { changes: 0 } };
          }
          return { success: true, meta: { changes: 0 } };
        },
        first: async () => {
          if (/FROM shipsite_auth_attempts WHERE state_hash=/.test(sql)) {
            return attempts.find((r) => r.state_hash === statement.args[0]) ?? null;
          }
          return null;
        },
        all: async () => (/PRAGMA table_info\(shipsite_sessions\)/.test(sql) ? { results: SESSION_SCHEMA } : { results: [] }),
      };
      return statement;
    },
    batch: async () => {},
  };
  return db;
}

function brokerEnv(failAttemptInserts = 0) {
  return {
    DB: stubDb(failAttemptInserts),
    SHIPSITE_SIGN_IN_BROKER: BROKER_URL,
    SHIPSITE_SIGN_IN_BROKER_KEY: BROKER_KEY,
    SHIPSITE_PROJECT_ID: "prj_test_project",
  };
}

// The real mounted chain, in worker.mjs's order: the platform auth module
// first, then the site's handleApi.
async function siteApi(path, env, headers = {}) {
  const url = new URL(path, ORIGIN);
  const request = new Request(url, { headers, redirect: "manual" });
  const authResponse = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID });
  if (authResponse) return authResponse;
  return handleApi(request, env, url);
}

async function api(path, env, headers = {}) {
  const url = new URL(path, ORIGIN);
  const request = new Request(url, { headers, redirect: "manual" });
  return handleApi(request, env, url);
}

function attemptCookieOf(res) {
  const setCookie = res.headers.get("Set-Cookie") || "";
  // ([^;]*) so a clearing cookie ("shipsite_oauth_attempts=; Max-Age=…") parses too.
  const match = /shipsite_oauth_attempts=([^;]*)/.exec(setCookie);
  return match ? match[1] : null;
}

// The broker's callback assertion, signed exactly as verifyBrokerAssertion
// expects: base64url(json).base64url(HMAC-SHA256(payload)).
async function brokerAssertion(state, subject = "google-sub-1", email = "visitor@example.com") {
  const payload = { v: 1, aud: ORIGIN, st: state, exp: Math.floor(Date.now() / 1000) + 300, sub: subject, email, name: "Test Visitor", pic: "https://lh3.example.com/a.jpg" };
  const body = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(BROKER_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  let binary = "";
  for (const byte of new Uint8Array(signature)) binary += String.fromCharCode(byte);
  return `${body}.${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

async function startSignIn(env, returnTo = "/api/pay/checkout?plan=pro") {
  const res = await siteApi(`/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`, env, { accept: "text/html" });
  assert.equal(res.status, 302);
  const redirect = new URL(res.headers.get("Location"));
  return { res, redirect, state: redirect.searchParams.get("siteState"), cookie: attemptCookieOf(res) };
}

test("signed-out checkout comes home with auth=required and continues into unified sign-in carrying the same checkout", async () => {
  const res = await api("/api/pay/checkout?plan=pro", { DB: stubDb() });
  assert.equal(res.status, 303);
  const location = res.headers.get("Location");
  assert.equal(location, "/?auth=required&returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");

  // What the home page would read out of that address.
  const action = authReturnAction(new URL(location, ORIGIN).search);
  assert.equal(action.kind, "required");
  assert.equal(action.returnTo, "/api/pay/checkout?plan=pro");
  assert.ok(/checkout/i.test(action.message), `message names checkout: ${action.message}`);
  assert.equal(action.startUrl, "/api/auth/google/start?returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");

  // And the unified start sends the browser to the owner's bridge with that
  // same returnTo stored as the post-sign-in destination.
  const env = brokerEnv();
  const { redirect, state, cookie } = await startSignIn(env);
  assert.equal(redirect.origin + redirect.pathname, "https://bridge.test/start");
  assert.equal(redirect.searchParams.get("project"), "prj_test_project");
  assert.equal(redirect.searchParams.get("returnTo"), `${ORIGIN}/api/auth/google/callback`);
  assert.match(state, /^[0-9a-f]{64}$/);
  assert.ok(cookie, "start sets the attempt proof cookie");
  const insert = env.DB.writes.find((w) => w.sql.includes("INSERT INTO shipsite_auth_attempts"));
  assert.ok(insert, "sign-in start stored its attempt");
  assert.equal(insert.args[2], `${ORIGIN}/api/pay/checkout?plan=pro`);
  assert.ok(insert.args[3] > Date.now() + 300_000, `the attempt outlives a slow consent screen: expires_at_ms=${insert.args[3]}`);
});

test("signed-out billing portal comes home with auth=required and returnTo /api/pay/portal", async () => {
  const res = await api("/api/pay/portal", { DB: stubDb() }, { accept: "text/html" });
  assert.equal(res.status, 303);
  const location = res.headers.get("Location");
  assert.equal(location, "/?auth=required&returnTo=%2Fapi%2Fpay%2Fportal");
  const action = authReturnAction(new URL(location, ORIGIN).search);
  assert.equal(action.kind, "required");
  assert.equal(action.returnTo, "/api/pay/portal");
  assert.equal(action.startUrl, "/api/auth/google/start?returnTo=%2Fapi%2Fpay%2Fportal");
  assert.ok(/subscription|manage|account/i.test(action.message), `message fits the portal: ${action.message}`);
});

test("the sign-in gate reports the unified broker binding, not Google client secrets", async () => {
  const ready = await siteApi("/api/auth/config", brokerEnv(), { "X-Requested-With": "fetch" });
  assert.equal(ready.status, 200);
  const body = await ready.json();
  assert.equal(body.sign_in_ready, true);
  assert.equal(body.unified_broker, true);
});

test("an external or malformed returnTo is refused, and the backend stores the home origin instead", async () => {
  for (const evil of ["https://evil.example/phish", "//evil.example/phish", "/\\evil.example", "javascript:alert(1)"]) {
    const search = `?auth=required&returnTo=${encodeURIComponent(evil)}`;
    const action = authReturnAction(search);
    assert.equal(action.returnTo, null, `returnTo refused: ${evil}`);
    assert.equal(action.startUrl, "/api/auth/google/start", `no returnTo carried: ${evil}`);
    assert.equal(action.kind, "required");
    assert.ok(action.message.length > 0);
  }
  // The auth module's own guard agrees: a bad returnTo on the start URL
  // stores the home origin as the destination.
  const env = brokerEnv();
  await siteApi(`/api/auth/google/start?returnTo=${encodeURIComponent("https://evil.example/phish")}`, env, { accept: "text/html" });
  const insert = env.DB.writes.find((w) => w.sql.includes("INSERT INTO shipsite_auth_attempts"));
  assert.ok(insert);
  assert.equal(insert.args[2], `${ORIGIN}/`);
});

test("a plain home visit triggers no sign-in redirect", () => {
  assert.equal(authReturnAction(""), null);
  assert.equal(authReturnAction("?"), null);
  assert.equal(authReturnAction("?plan=pro"), null);
  assert.equal(authReturnAction("?auth=success"), null);
  // auth=required without a returnTo is still a required sign-in, but carries
  // no destination; withoutAuthParams is what cleans the address bar.
  const bare = authReturnAction("?auth=required");
  assert.equal(bare.returnTo, null);
  assert.equal(bare.startUrl, "/api/auth/google/start");
});

test("sign-in failures answer with an understandable message and a retry link, not a silent trip home", () => {
  for (const kind of ["state_failed", "google_failed", "not_configured", "google_not_connected", "rate_limited"]) {
    const action = authReturnAction(`?auth=${kind}`);
    assert.ok(action, `${kind} produces an action`);
    assert.ok(action.message.length > 20, `${kind} message says what happened`);
    assert.ok(action.startUrl.startsWith("/api/auth/google/start"), `${kind} retry link goes to sign-in`);
  }
});

test("safeReturnTo mirrors the backend's local rules", () => {
  assert.equal(safeReturnTo("/api/pay/checkout?plan=pro"), "/api/pay/checkout?plan=pro");
  assert.equal(safeReturnTo("/pricing/"), "/pricing/");
  assert.equal(safeReturnTo("/stats//phish"), "/stats//phish");
  assert.equal(safeReturnTo("https://evil.example"), null);
  assert.equal(safeReturnTo("//evil.example"), null);
  assert.equal(safeReturnTo("/\\evil"), null);
  assert.equal(safeReturnTo("javascript:alert(1)"), null);
  assert.equal(safeReturnTo(""), null);
  assert.equal(safeReturnTo(`/${"a".repeat(600)}`), `/${"a".repeat(600)}`.slice(0, 500));
});

test("a cancelled broker login returns to the stored destination with the error named, and consumes the attempt", async () => {
  const env = brokerEnv();
  const { state, cookie } = await startSignIn(env);
  const cancel = await siteApi(`/api/auth/google/callback?broker_state=${state}&shipsite_broker_error=access_denied`, env, { accept: "text/html", cookie: `shipsite_oauth_attempts=${cookie}` });
  assert.equal(cancel.status, 302);
  assert.equal(cancel.headers.get("Location"), `${ORIGIN}/api/pay/checkout?plan=pro&sign_in_error=google_login_cancelled`);
  assert.equal(env.DB.attempts[0].used_at_ms != null, true, "the cancelled attempt is single-use");
  assert.equal(env.DB.sessions.length, 0, "a cancelled login creates no session");
  const reset = attemptCookieOf(cancel);
  assert.ok(reset != null && !reset.includes(state), "the consumed state is cleared from the cookie");
});

test("a signed broker assertion finishes sign-in: session row, session cookies, return to the stored destination", async () => {
  const env = brokerEnv();
  const { state, cookie } = await startSignIn(env);
  const assertion = await brokerAssertion(state);
  const done = await siteApi(`/api/auth/google/callback?broker_state=${state}&shipsite_assertion=${assertion}`, env, { accept: "text/html", cookie: `shipsite_oauth_attempts=${cookie}` });
  assert.equal(done.status, 302);
  assert.equal(done.headers.get("Location"), `${ORIGIN}/api/pay/checkout?plan=pro`);
  const setCookie = done.headers.get("Set-Cookie") || "";
  assert.ok(/shipsite_session=/.test(setCookie), "the sign-in sets the session cookie");
  assert.equal(env.DB.sessions.length, 1, "one standard shipsite_sessions row written");
  const insert = env.DB.writes.find((w) => w.sql.includes("INSERT INTO shipsite_sessions"));
  assert.ok(insert, "the session insert carries the verified identity");
  assert.ok(insert.args.includes("visitor@example.com"), "the session row carries the verified email");
  assert.ok(env.DB.identities.some((i) => i.email === "visitor@example.com"), "the Google identity is mapped");
  // A replay of the same callback is refused: the attempt is single-use.
  const replay = await siteApi(`/api/auth/google/callback?broker_state=${state}&shipsite_assertion=${assertion}`, env, { accept: "text/html", cookie: `shipsite_oauth_attempts=${cookie}` });
  assert.equal(replay.status, 400);
  assert.equal((await replay.json()).error, "state_invalid_expired_or_used");
});

test("a callback whose attempt cookie does not carry this state's proof is refused, and creates no session", async () => {
  const env = brokerEnv();
  const first = await startSignIn(env);
  const assertion = await brokerAssertion(first.state);
  // A second Sign in press overwrites the attempt cookie; the first callback
  // arrives with only the newer attempt's proof.
  const second = await startSignIn(env, "/pricing/");
  const refused = await siteApi(`/api/auth/google/callback?broker_state=${first.state}&shipsite_assertion=${assertion}`, env, { accept: "text/html", cookie: `shipsite_oauth_attempts=${second.cookie}` });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).error, "state_invalid_expired_or_used");
  assert.equal(env.DB.sessions.length, 0);
});

test("a callback whose state was never stored or is expired is refused", async () => {
  const env = brokerEnv();
  const ghost = `${"a".repeat(64)}`;
  const res = await siteApi(`/api/auth/google/callback?broker_state=${ghost}&shipsite_assertion=${await brokerAssertion(ghost)}`, env, { accept: "text/html" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "state_invalid_expired_or_used");
  assert.equal(env.DB.sessions.length, 0);
});

test("the frontend restores a stored returnTo onto a failure that arrives without one", () => {
  const action = authReturnAction("?auth=google_failed");
  assert.equal(action.returnTo, null);
  const restored = failureActionWithStoredReturnTo("google_failed", "/api/pay/checkout?plan=pro");
  assert.equal(restored.returnTo, "/api/pay/checkout?plan=pro");
  assert.equal(restored.startUrl, "/api/auth/google/start?returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");
  // an external stored value is refused like any other
  assert.equal(failureActionWithStoredReturnTo("google_failed", "https://evil.example/phish"), null);
});

test("withoutAuthParams cleans the auth params and keeps the rest", () => {
  assert.equal(withoutAuthParams(`${ORIGIN}/?auth=required&returnTo=%2Fx&plan=pro`), "/?plan=pro");
  assert.equal(withoutAuthParams(`${ORIGIN}/?plan=pro`), "/?plan=pro");
  assert.equal(withoutAuthParams(`${ORIGIN}/?auth=google_failed`), "/");
});
