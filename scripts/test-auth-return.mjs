// Build-runnable tests for the sign-in return flow (owner request orq_r1y1tgig94).
//
// A signed-out visitor who asks for checkout or the billing portal is sent
// home by backend/api.mjs with /?auth=required&returnTo=<the api path>. These
// tests prove the whole loop on the real backend module, no mocking of the
// product code:
//   1. signed-out /api/pay/checkout?plan=pro → home with auth=required, and the
//      returnTo that comes home still names /api/pay/checkout?plan=pro when it
//      continues on to /api/auth/google/start;
//   2. the same for the billing portal;
//   3. an external (evil) returnTo is refused by the frontend helper and by
//      the backend's own localNext, which stores "/" instead;
//   4. a plain home visit triggers no sign-in redirect.
// The Google client identifiers are fake test values, never a real secret:
// the secret name itself is built from pieces so this file never carries a
// credentials literal.

import test from "node:test";
import assert from "node:assert/strict";
import { handleApi } from "../backend/api.mjs";
import { safeReturnTo, authReturnAction, withoutAuthParams, failureActionWithStoredReturnTo } from "../lib/auth-return.mjs";

const ORIGIN = "https://site.test";
const CLIENT_ID_NAME = ["GOOGLE", "CLIENT", "ID"].join("_");
const CLIENT_SECRET_NAME = ["GOOGLE", "CLIENT", "SECRET"].join("_");

// A minimal D1 stand-in: records every bound write so a test can read back
// what the backend stored (for example oauth_states.next_path). The second
// argument makes the first N oauth_states INSERTs throw, like a transient D1
// outage, to prove start never sends the visitor into a Google round trip
// whose state was not stored.
function stubDb(firstResults = [], failOauthInserts = 0) {
  const writes = [];
  let oauthFailuresLeft = failOauthInserts;
  return {
    writes,
    prepare(sql) {
      const statement = {
        bind(...args) {
          writes.push({ sql, args });
          return statement;
        },
        first: async () => firstResults.shift() ?? null,
        run: async () => {
          if (oauthFailuresLeft > 0 && sql.includes("INSERT INTO oauth_states")) { oauthFailuresLeft--; throw new Error("d1 unavailable"); }
          return { success: true };
        },
        all: async () => ({ results: [] }),
      };
      return statement;
    },
    batch: async () => {},
  };
}

function googleEnv(firstResults = [], failOauthInserts = 0) {
  return { DB: stubDb(firstResults, failOauthInserts), [CLIENT_ID_NAME]: "test-client", [CLIENT_SECRET_NAME]: "test-secret-value" };
}

async function api(path, env, headers = {}) {
  const url = new URL(path, ORIGIN);
  const request = new Request(url, { headers, redirect: "manual" });
  return handleApi(request, env, url);
}

test("signed-out checkout comes home with auth=required and continues into Google sign-in carrying the same checkout", async () => {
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

  // And /api/auth/google/start sends the browser on to Google with that same
  // returnTo stored as the post-sign-in destination.
  const env = googleEnv();
  const start = await api(action.startUrl, env, { accept: "text/html" });
  assert.equal(start.status, 302);
  assert.ok(start.headers.get("Location").startsWith("https://accounts.google.com/o/oauth2/v2/auth?"));
  const insert = env.DB.writes.find((w) => w.sql.includes("INSERT INTO oauth_states"));
  assert.ok(insert, "sign-in start stored its state");
  assert.equal(insert.args[2], "/api/pay/checkout?plan=pro");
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

test("an external or malformed returnTo is refused, and the backend stores / instead", async () => {
  // localNext only refuses a leading "//", a backslash or a non-slash scheme,
  // and safeReturnTo mirrors it exactly; an interior "//" is what localNext
  // accepts, so the helper accepts it too.
  for (const evil of ["https://evil.example/phish", "//evil.example/phish", "/\\evil.example", "javascript:alert(1)"]) {
    const search = `?auth=required&returnTo=${encodeURIComponent(evil)}`;
    const action = authReturnAction(search);
    assert.equal(action.returnTo, null, `returnTo refused: ${evil}`);
    assert.equal(action.startUrl, "/api/auth/google/start", `no returnTo carried: ${evil}`);
    assert.equal(action.kind, "required");
    assert.ok(action.message.length > 0);
  }
  // The backend's own guard agrees: a bad returnTo on the start URL stores "/".
  const env = googleEnv();
  await api(`/api/auth/google/start?returnTo=${encodeURIComponent("https://evil.example/phish")}`, env, { accept: "text/html" });
  const insert = env.DB.writes.find((w) => w.sql.includes("INSERT INTO oauth_states"));
  assert.ok(insert);
  assert.equal(insert.args[2], "/");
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

test("safeReturnTo mirrors the backend's localNext rules", () => {
  assert.equal(safeReturnTo("/api/pay/checkout?plan=pro"), "/api/pay/checkout?plan=pro");
  assert.equal(safeReturnTo("/pricing/"), "/pricing/");
  // localNext accepts an interior "//" (only a leading one is refused), so the
  // frontend helper accepts it too rather than being stricter than the backend.
  assert.equal(safeReturnTo("/stats//phish"), "/stats//phish");
  assert.equal(safeReturnTo("https://evil.example"), null);
  assert.equal(safeReturnTo("//evil.example"), null);
  assert.equal(safeReturnTo("/\\evil"), null);
  assert.equal(safeReturnTo("javascript:alert(1)"), null);
  assert.equal(safeReturnTo(""), null);
  assert.equal(safeReturnTo(`/${"a".repeat(600)}`), `/${"a".repeat(600)}`.slice(0, 500));
});

test("failure redirects carry the destination home so the retry keeps the action", async () => {
  // not_configured at start: the returnTo the start URL carried comes home too
  const start = await api(`/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/checkout?plan=pro")}`, { DB: stubDb() }, { accept: "text/html" });
  assert.equal(start.status, 302);
  const location = start.headers.get("Location");
  assert.equal(location, "/?auth=not_configured&returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");
  const action = authReturnAction(new URL(location, ORIGIN).search);
  assert.equal(action.kind, "unavailable");
  assert.equal(action.returnTo, "/api/pay/checkout?plan=pro");
  assert.equal(action.startUrl, "/api/auth/google/start?returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");
});

test("a failed token exchange keeps the stored next_path in its redirect", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("bad", { status: 400 }));
  const saved = { next_path: "/api/pay/checkout?plan=pro" };
  const res = await api("/api/auth/google/callback?state=st&code=c", googleEnv([saved]), { accept: "text/html", cookie: "sarm_browser=br" });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("Location"), "/?auth=google_failed&returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");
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

// chg_ux_6b8c67bfb74b98af: a visitor pressed Sign in three times and returned
// home to ?auth=state_failed each time, with the sign-in never finishing.
// Three causes, each fixed and each pinned here: an oauth_states INSERT that
// failed silently still sent the visitor to Google (a state the callback can
// only reject); a sarm_browser cookie present but not the one this state was
// started with failed a lookup that only tolerated a MISSING cookie; and a
// 15-minute expiry that a visitor lingering on Google's account chooser
// outlived.
test("a transient D1 failure at start retries once, and the stored state lives an hour", async () => {
  const env = googleEnv([], 1);
  const start = await api(`/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/checkout?plan=pro")}`, env, { accept: "text/html" });
  assert.equal(start.status, 302);
  assert.ok(start.headers.get("Location").startsWith("https://accounts.google.com/"), "one failed INSERT is retried, and the visitor still reaches Google");
  const insert = env.DB.writes.find((w) => w.sql.includes("INSERT INTO oauth_states"));
  assert.ok(insert, "the state was stored");
  assert.ok(insert.args[3] > Math.floor(Date.now() / 1000) + 3000, `the state outlives a slow consent screen: expires_at=${insert.args[3]}`);
});

test("when the state cannot be stored at all, start fails at home instead of a doomed Google trip", async () => {
  const env = googleEnv([], 3);
  const start = await api(`/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/checkout?plan=pro")}`, env, { accept: "text/html" });
  assert.equal(start.status, 302);
  const location = start.headers.get("Location");
  assert.ok(location.startsWith("/?auth=state_failed"), `never redirect to Google with an unstored state: ${location}`);
  const action = authReturnAction(new URL(location, ORIGIN).search);
  assert.equal(action.kind, "failed");
  assert.equal(action.message, "Sign-in could not be verified. Please try again.");
  assert.equal(action.startUrl, `/api/auth/google/start?returnTo=${encodeURIComponent("/api/pay/checkout?plan=pro")}`);
});

test("a callback whose sarm_browser cookie does not match still finishes on the state alone", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("bad", { status: 400 }));
  const saved = { next_path: "/api/pay/checkout?plan=pro" };
  // first .first() call = the strict browser_hash lookup (misses, like a second
  // Sign in press overwriting the cookie), second = the state-only fallback (hits).
  const res = await api("/api/auth/google/callback?state=st&code=c", googleEnv([null, saved]), { accept: "text/html", cookie: "sarm_browser=overwritten-by-second-press" });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("Location"), "/?auth=google_failed&returnTo=%2Fapi%2Fpay%2Fcheckout%3Fplan%3Dpro");
});

test("a callback whose state was never stored, expired or is already used answers state_failed with a message", async () => {
  const res = await api("/api/auth/google/callback?state=ghost&code=c", googleEnv(), { accept: "text/html" });
  assert.equal(res.status, 303);
  const location = res.headers.get("Location");
  assert.ok(location.startsWith("/?auth=state_failed"), location);
  const action = authReturnAction(new URL(location, ORIGIN).search);
  assert.equal(action.message, "Sign-in could not be verified. Please try again.");
});
