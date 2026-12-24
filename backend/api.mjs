const encoder = new TextEncoder();
const decoder = new TextDecoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const b64decode = value => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
const now = () => Math.floor(Date.now() / 1000);
const iso = value => new Date(value * 1000).toISOString();
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
async function hash(value) { return b64(await crypto.subtle.digest("SHA-256", encoder.encode(value))); }
function json(body, status = 200, headers = {}) { return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } }); }
function error(code, status, message) { return json({ ok: false, error: code, message }, status); }
function cookies(request) { return Object.fromEntries((request.headers.get("Cookie") || "").split(";").map(x => x.trim().split("=")).filter(x => x.length === 2).map(([k, v]) => [k, decodeURIComponent(v)])); }
function cookie(name, value, maxAge, secure = true) { return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`; }
function clearCookie(name, secure = true) { return cookie(name, "", 0, secure); }
function secure(request) { return new URL(request.url).protocol === "https:"; }
function redirect(location, headers = new Headers(), status = 303) { headers.set("Location", location); return new Response(null, { status, headers }); }
function sameOrigin(request, url) { const origin = request.headers.get("Origin"); return !origin || origin === url.origin; }
function localNext(value) { return typeof value === "string" && /^\/(?!\/)/.test(value) && !value.includes("\\") ? value.slice(0, 500) : "/"; }
function stripeKey(env) { return env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY; }
function priceFor(env, tier) { if (env.SHIPSITE_ENVIRONMENT === "production") return tier === "pro" ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_PRO_YEARLY; return tier === "pro" ? env.STRIPE_TEST_PRICE_PRO : env.STRIPE_TEST_PRICE_PRO_YEARLY; }
const PRICES = { pro: { amount: 499, interval: "month" }, "pro-year": { amount: 4990, interval: "year" } };
async function stripe(env, path, options = {}, idempotency) { const key = stripeKey(env); if (!key) throw new Error("payment_not_connected"); const headers = { Authorization: `Bearer ${key}`, ...(options.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}), ...(idempotency ? { "Idempotency-Key": idempotency } : {}) }; const response = await fetch(`https://api.stripe.com${path}`, { ...options, headers }); const body = await response.json().catch(() => ({})); if (!response.ok) throw new Error(body.error?.message || `stripe_${response.status}`); return body; }
async function currentUser(request, env) { const token = cookies(request).sarm_session; if (!token) return null; const tokenHash = await hash(token); const row = await env.DB.prepare("SELECT u.*, s.id AS session_id, s.expires_at FROM login_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?").bind(tokenHash, now()).first(); if (!row) return null; const plan = await env.DB.prepare("SELECT * FROM plan_grants WHERE user_id=? AND active=1 AND paid_through>?").bind(row.id, now()).first(); return { ...row, plan: plan?.tier || "free", subscription: !!plan }; }
// Platform-standard session (lib/shipsite-auth.mjs writes shipsite_sessions
// and sets the shipsite_session cookie; token_hash is the hex SHA-256 of the
// cookie token). The site's own /api/auth/me and /api/auth/logout read and
// revoke it; only when no standard session answers do they fall back to the
// site's own direct Google session, so sessions created before the mount
// stay valid.
async function standardSession(request, env) {
  if (!env.DB) return null;
  const token = cookies(request).shipsite_session;
  if (!token) return null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
    const tokenHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const row = await env.DB.prepare("SELECT id,user_sub,user_email,expires_at FROM shipsite_sessions WHERE token_hash=? AND expires_at>? ORDER BY expires_at DESC LIMIT 1").bind(tokenHash, new Date().toISOString()).first();
    if (!row) return null;
    return { id: row.id, user_sub: row.user_sub, user_email: row.user_email, expires_at: row.expires_at };
  } catch (sessionError) { console.warn("shipsite_session_lookup", String(sessionError)); return null; }
}
// The plan a standard-session account holds: plan_grants keyed through the
// users row the sub or email maps to. No grant, or one past its paid_through,
// reads as free.
async function standardAccountGrant(env, userSub, userEmail) {
  if (!env.DB) return null;
  try {
    let row = null;
    if (userSub) row = await env.DB.prepare("SELECT g.tier,g.paid_through FROM plan_grants g JOIN users u ON u.id=g.user_id WHERE u.google_sub=? AND g.active=1 ORDER BY g.paid_through DESC LIMIT 1").bind(userSub).first();
    if (!row && userSub) row = await env.DB.prepare("SELECT tier,paid_through FROM plan_grants WHERE user_id=? AND active=1 ORDER BY paid_through DESC LIMIT 1").bind(userSub).first();
    if (!row && userEmail) row = await env.DB.prepare("SELECT g.tier,g.paid_through FROM plan_grants g JOIN users u ON u.id=g.user_id WHERE LOWER(u.email)=LOWER(?) AND g.active=1 ORDER BY g.paid_through DESC LIMIT 1").bind(userEmail).first();
    if (!row || Number(row.paid_through) <= now()) return null;
    return { tier: row.tier, paid_through: Number(row.paid_through), subscription: true };
  } catch (grantError) { console.warn("shipsite_grant_lookup", String(grantError)); return null; }
}
async function rateLimit(env, request, bucket, limit, seconds) { try { const ip = request.headers.get("CF-Connecting-IP") || "unknown"; const key = await hash(`${bucket}:${ip}`); const window = Math.floor(now() / seconds); const id = `${key}:${window}`; await env.DB.prepare("INSERT INTO rate_limits (id,window_started,hits) VALUES (?,?,1) ON CONFLICT(id) DO UPDATE SET hits=hits+1").bind(id, window).run(); const row = await env.DB.prepare("SELECT hits FROM rate_limits WHERE id=?").bind(id).first(); return Number(row?.hits || 0) <= limit; } catch { return true; } }
function safePath(request, url, path) { return `${url.origin}${path}`; }
async function googleKeys(kid) { const res = await fetch("https://www.googleapis.com/oauth2/v3/certs"); if (!res.ok) throw new Error("google_keys"); const body = await res.json(); const jwk = body.keys.find(k => k.kid === kid); if (!jwk) throw new Error("google_key"); return crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]); }
async function verifyGoogle(token, env) { const [head, payload, signature] = token.split("."); if (!signature) throw new Error("google_token"); const header = JSON.parse(new TextDecoder().decode(b64decode(head))); const claims = JSON.parse(decoder.decode(b64decode(payload))); const key = await googleKeys(header.kid); const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64decode(signature), encoder.encode(`${head}.${payload}`)); if (!valid || claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com" || claims.aud !== env.GOOGLE_CLIENT_ID || claims.exp < now() || claims.iat > now() + 60 || !claims.email_verified) throw new Error("google_claims"); return claims; }
async function recordOrderEvent(env, event, data) { await env.DB.prepare("INSERT INTO order_events (id,provider_event_id,event_type,created_at,received_at,mode,account_id,provider_customer_id,provider_order_id,tier,amount_usd,status,raw_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(event.id, event.id, event.type, event.created, now(), event.livemode ? "live" : "test", data.metadata?.account_id || null, data.customer || null, data.id, data.metadata?.tier || null, Number(data.amount_total || data.amount_paid || 0) / 100, "recorded", JSON.stringify(event)).run(); }
async function grantForInvoice(env, event) { const invoice = event.data.object; const customer = invoice.customer; const account = invoice.metadata?.account_id; if (!account || invoice.status !== "paid") return; const subscriptionId = invoice.subscription; if (!subscriptionId) return; const sub = await stripe(env, `/v1/subscriptions/${subscriptionId}`); const item = sub.items?.data?.[0]; const price = item?.price?.id; const tier = price === priceFor(env, "pro") ? "pro" : price === priceFor(env, "pro-year") ? "pro-year" : null; if (!tier || !["active", "trialing"].includes(sub.status)) return; const paidThrough = item.current_period_end || sub.current_period_end; await env.DB.prepare("INSERT INTO plan_grants (user_id,tier,active,provider_customer_id,provider_order_id,started_at,paid_through,updated_at) VALUES (?,?,1,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET tier=excluded.tier,active=1,provider_customer_id=excluded.provider_customer_id,provider_order_id=excluded.provider_order_id,paid_through=excluded.paid_through,updated_at=excluded.updated_at").bind(account, tier, customer, subscriptionId, sub.start_date || now(), paidThrough, now()).run(); await env.DB.prepare("UPDATE orders SET tier=?,amount_usd=?,paid_through=?,status='paid' WHERE provider_order_id=?").bind(tier, Number(invoice.amount_paid || 0) / 100, iso(paidThrough), subscriptionId).run(); await recordEvent(env, "purchase", { cycle: tier === "pro-year" ? "yearly" : "monthly" }, `evs_${await hash16(invoice.id + ":purchase")}`); }
const hex16 = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("");
async function hash16(value) { const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value)); return [...new Uint8Array(digest)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join(""); }
// The site's one measurement record (owner-accounts.md "Events"): every
// Worker-recorded event goes through here — the payment funnel's verified
// moments only, with just the category the PRD allows (entry, cycle) and an
// "evs_" id so a browser-reported row can never claim them. It never breaks
// the route it sits in.
// Conversion check step 8 — Recovery (owner request orq_r18feipf1l): every
// checkout this site opens leaves one row, so an abandoned checkout is counted
// and the visitor who comes back is shown the very plan they left. The row keeps
// the provider's own deadline; the countdown reads it and is never reset.
const RECOVERY_WINDOW_SECONDS = 7200; // hours, not a day (owner-accounts.md: Stripe after_expiration)
function planLabel(tier) { return tier === "pro-year" ? "Pro yearly" : "Pro"; }
function priceLabel(tier) { const price = PRICES[tier]; if (!price) return ""; const amount = `$${(price.amount / 100).toFixed(2)}`; return price.interval === "year" ? `${amount} a year` : `${amount} a month`; }
async function recordCheckoutRecovery(env, { accountId, email, tier, providerOrderId, resumeUrl, expiresAt, status = "open" }) {
  if (!accountId || !PRICES[tier]) return;
  try {
    if (!providerOrderId) {
      const open = await env.DB.prepare("SELECT id FROM checkout_recoveries WHERE account_id=? AND tier=? AND provider_order_id IS NULL AND status IN ('open','abandoned')").bind(accountId, tier).first();
      if (open) { await env.DB.prepare("UPDATE checkout_recoveries SET status=?, updated_at=? WHERE id=?").bind(status, now(), open.id).run(); return; }
    }
    await env.DB.prepare("INSERT INTO checkout_recoveries (id,account_id,email,tier,amount_usd,price_interval,mode,provider_order_id,consent,status,resume_url,expires_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,0,?,?,?,?,?) ON CONFLICT(provider_order_id) DO UPDATE SET status=CASE WHEN checkout_recoveries.status='recovered' THEN 'recovered' ELSE excluded.status END, resume_url=COALESCE(excluded.resume_url,checkout_recoveries.resume_url), expires_at=MAX(checkout_recoveries.expires_at,excluded.expires_at), updated_at=excluded.updated_at")
      .bind(crypto.randomUUID(), accountId, email || null, tier, PRICES[tier].amount / 100, PRICES[tier].interval, env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test", providerOrderId || null, status, resumeUrl || null, expiresAt, now(), now()).run();
  } catch (recoveryError) { console.error("checkout_recovery", String(recoveryError)); }
}
async function markCheckoutAbandoned(env, session, eventId) {
  const recoveryUrl = session?.after_expiration?.recovery?.url || null;
  try {
    const result = await env.DB.prepare("UPDATE checkout_recoveries SET status='abandoned', consent=?, resume_url=COALESCE(?,resume_url), updated_at=? WHERE provider_order_id=? AND status<>'recovered'").bind(session?.consent?.promotions === "opt_in" ? 1 : 0, recoveryUrl, now(), session?.id).run();
    if (result?.meta?.changes) await recordEvent(env, "checkout_abandoned", { tier: session?.metadata?.tier || null, promotions_consent: session?.consent?.promotions || "none" }, `evs_${await hash16(eventId + ":checkout_abandoned")}`);
  } catch (recoveryError) { console.error("checkout_abandoned", String(recoveryError)); }
}
async function markCheckoutRecovered(env, providerOrderId, eventId) {
  try {
    const result = await env.DB.prepare("UPDATE checkout_recoveries SET status='recovered', recovered_at=?, updated_at=? WHERE provider_order_id=? AND status<>'recovered'").bind(now(), now(), providerOrderId).run();
    if (result?.meta?.changes) await recordEvent(env, "checkout_recovered", {}, `evs_${await hash16(eventId + ":checkout_recovered")}`);
  } catch (recoveryError) { console.error("checkout_recovered", String(recoveryError)); }
}
// Shared Stripe fulfillment, entry-point agnostic (owner-accounts.md
// "Fulfillment"): /api/pay/webhook verifies STRIPE_WEBHOOK_SECRET and calls
// this; /api/pay/relay is verified by handleShipsiteRelay with the relay
// secret and calls this through its `fulfill`. No signature or relay-secret
// check happens here — the event arrives already verified. The order_events
// row (UNIQUE provider_event_id) dedupes retries through either entry point,
// so an event granted once is never granted twice, whatever route delivered
// it. Returns { received: true } only after the writes commit; throws or
// returns false so the caller can fail the delivery.
export async function fulfillStripeEvent(event, env) {
  const data = event?.data?.object || {};
  // An event tagged with another site's project id (a shared Stripe account,
  // a misrouted delivery) is acknowledged without side effects: it never
  // grants, orders or recovers anything here.
  const eventProject = data.metadata?.shipsite_project_id || "";
  if (eventProject && env.SHIPSITE_PROJECT_ID && eventProject !== env.SHIPSITE_PROJECT_ID) return { received: true, ignored: true };
  try { await recordOrderEvent(env, event, data); } catch (e) { if (String(e).includes("UNIQUE")) return { received: true, duplicate: true }; throw e; }
  // The order id the checkout put in the session's metadata names the same
  // orders row checkout created, so the signed event joins this exact row.
  const orderId = data.metadata?.order_id || crypto.randomUUID();
  if (event.type === "checkout.session.completed") { await env.DB.prepare("INSERT INTO orders (id,provider,mode,idempotency_key,account_id,provider_customer_id,provider_order_id,tier,amount_usd,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(provider_order_id) DO UPDATE SET status='paid',updated_at=excluded.updated_at").bind(orderId, "stripe", event.livemode ? "live" : "test", `stripe-${event.id}`, data.metadata?.account_id, data.customer, data.id, data.metadata?.tier, Number(data.amount_total || 0) / 100, "paid", now(), now()).run(); await recordEvent(env, "checkout_completed", { cycle: data.metadata?.tier === "pro-year" ? "yearly" : "monthly" }, `evs_${await hash16(event.id + ":checkout_completed")}`); await markCheckoutRecovered(env, data.id, event.id); }
  if (event.type === "checkout.session.expired") { await markCheckoutAbandoned(env, data, event.id); await recordEvent(env, "checkout_expired", { promotions_consent: data.consent?.promotions || "none" }, `evs_${await hash16(event.id + ":checkout_expired")}`); }
  if (event.type === "invoice.paid") await grantForInvoice(env, event);
  if (event.type === "customer.subscription.deleted") await env.DB.prepare("UPDATE plan_grants SET active=0,updated_at=? WHERE provider_order_id=? AND paid_through<=?").bind(now(), data.id, now()).run();
  return { received: true };
}
async function recordEvent(env, name, props = {}, id) {
  try { await env.DB.prepare("INSERT OR IGNORE INTO shipsite_events (id,name,path,props,occurred_at) VALUES (?,?,?,?,?)").bind(id ?? `evs_${hex16()}`, name, "/", Object.keys(props).length ? JSON.stringify(props) : null, new Date().toISOString()).run(); } catch { /* measurement must never break the route */ }
}
// The Worker creates its own schema on a database that has no tables yet
// (the build check and a first boot boot from an empty local D1, and the
// events route writes rate_limits before it can answer anything). All
// statements are idempotent, so this is safe on a migrated database too.
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, google_sub TEXT UNIQUE, email TEXT UNIQUE, name TEXT, picture TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS users_email ON users(email)",
  "CREATE INDEX IF NOT EXISTS users_google_sub ON users(google_sub)",
  "CREATE TABLE IF NOT EXISTS login_sessions (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS login_sessions_expiry ON login_sessions(expires_at)",
  "CREATE TABLE IF NOT EXISTS oauth_states (state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, next_path TEXT NOT NULL, expires_at INTEGER NOT NULL, consumed_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS oauth_states_expiry ON oauth_states(expires_at)",
  "CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, provider TEXT NOT NULL, mode TEXT NOT NULL, idempotency_key TEXT UNIQUE, account_id TEXT, provider_customer_id TEXT, provider_order_id TEXT UNIQUE, tier TEXT, amount_usd REAL, status TEXT NOT NULL, checkout_url TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS orders_pending ON orders(account_id, status)",
  "CREATE TABLE IF NOT EXISTS plan_grants (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, tier TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, provider_customer_id TEXT, provider_order_id TEXT, started_at INTEGER, paid_through INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS plan_grants_paid_through ON plan_grants(paid_through)",
  "CREATE TABLE IF NOT EXISTS rate_limits (id TEXT PRIMARY KEY, window_started INTEGER NOT NULL, hits INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS rate_limits_window ON rate_limits(window_started)",
  "CREATE TABLE IF NOT EXISTS order_events (id TEXT PRIMARY KEY, provider_event_id TEXT NOT NULL UNIQUE, event_type TEXT NOT NULL, created_at INTEGER, received_at INTEGER NOT NULL, mode TEXT, account_id TEXT, provider_customer_id TEXT, provider_order_id TEXT, tier TEXT, amount_usd REAL, status TEXT, raw_json TEXT NOT NULL)",
  // The Studio inbox holds both channels: the contact form's rows (email,
  // message) and the domain mail the Worker's email() handler keeps (path =
  // "mail:<address>", payload = the parsed mail), so a database this schema
  // creates from empty can take either write (migrations/0006 does the same on
  // the databases created earlier).
  "CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, email TEXT, message TEXT, path TEXT, payload TEXT, created_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS contact_messages_created ON shipsite_contact_messages(created_at)",
  "CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT, props TEXT, occurred_at TEXT NOT NULL, sid TEXT)",
  "CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at)",
  "CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name)",
  "CREATE TABLE IF NOT EXISTS checkout_recoveries (id TEXT PRIMARY KEY, account_id TEXT, email TEXT, tier TEXT NOT NULL, amount_usd REAL, price_interval TEXT, mode TEXT, provider_order_id TEXT UNIQUE, consent INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', resume_url TEXT, expires_at INTEGER, offered_at INTEGER, resumed_at INTEGER, dismissed_at INTEGER, recovered_at INTEGER, created_at INTEGER, updated_at INTEGER)",
  "CREATE INDEX IF NOT EXISTS checkout_recoveries_account ON checkout_recoveries (account_id, status)",
  "CREATE INDEX IF NOT EXISTS checkout_recoveries_status ON checkout_recoveries (status, created_at)"
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  try { await env.DB.batch(SCHEMA.map(statement => env.DB.prepare(statement))); schemaReady = true; }
  catch { schemaReady = false; }
}
export async function handleApi(request, env, url) {
  const path = url.pathname;
  try {
    await ensureSchema(env);
    if (path === "/api/auth/config" && request.method === "GET") { const connected = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET); return json({ sign_in_ready: connected }); }
    // A failure redirect carries the destination home with it, the same
    // returnTo contract as the auth=required redirects, so the home page's
    // retry link continues to the checkout or portal the visitor asked for.
    const returnTail = (value) => {
      const next = localNext(value);
      return next && next !== "/" ? `&returnTo=${encodeURIComponent(next)}` : "";
    };
    if (path === "/api/auth/google/start" && request.method === "GET") {
      // Sign-in readiness gate (semantic:backend:sign-in-readiness): while the
      // Google keys are not bound, a script's call still gets 409 with the same
      // error /api/auth/config's sign_in_ready:false implies, never a redirect
      // that would send a probe on to Google with no client id. A browser
      // request (a navigation or an Accept: text/html call, not fetch) is sent
      // home instead of a raw JSON error, where the page can surface that
      // sign-in is not set up yet.
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        const accept = request.headers.get("Accept") || "";
        if (accept.includes("text/html") && request.headers.get("X-Requested-With") !== "fetch") return redirect(`/?auth=not_configured${returnTail(url.searchParams.get("returnTo"))}`, new Headers(), 302);
        return json({ error: "google_auth_not_configured" }, 409);
      }
      if (!sameOrigin(request, url)) return error("forbidden", 403, "Start sign-in from this site.");
      // semantic:backend:sign-in-readiness: when the keys are bound, config has
      // already promised sign_in_ready, so this route must never answer 500.
      // But it must also never send the browser into a Google round trip whose
      // state was not stored: the callback can only answer an unstored state
      // with ?auth=state_failed, which is exactly the loop the visitor the
      // owner reported was stuck in. So a D1 failure gets one retry, and if the
      // store still fails the browser goes straight home with auth=state_failed
      // — the page then shows the failure message and the retry link at once,
      // instead of a guaranteed-failing trip through Google.
      let state, browser;
      try {
        if (!await rateLimit(env, request, "auth", 20, 600)) {
          // A browser navigation (the auth notice's Sign in link, or the Get
          // Pro → sign-in hop) must never land on a raw JSON error page: it
          // goes home with auth=rate_limited, where the page shows the message
          // and the retry link with the returnTo intact. Scripts keep the JSON.
          const accept = request.headers.get("Accept") || "";
          if (accept.includes("text/html") && request.headers.get("X-Requested-With") !== "fetch") return redirect(`/?auth=rate_limited${returnTail(url.searchParams.get("returnTo"))}`, new Headers(), 302);
          return error("rate_limited", 429, "Too many sign-in attempts. Try again later.");
        }
        // The checkout the buyer pressed (the returnTo) travels inside the state
        // parameter as well as in the stored row: Google hands the state back even
        // when it refuses the sign-in, so the failure notice and its retry link can
        // still return the buyer to the checkout they pressed (orq_r1c19cq23g).
        // The random prefix stays the unguessable proof.
        const wantReturn = localNext(url.searchParams.get("returnTo"));
        state = `${random()}.${encodeURIComponent(wantReturn)}`; browser = random();
        const storeState = async () => env.DB.prepare("INSERT INTO oauth_states (state_hash,browser_hash,next_path,expires_at) VALUES (?,?,?,?)").bind(await hash(state), await hash(browser), wantReturn, now() + 3600).run();
        try { await storeState(); } catch (retry) { await storeState(); }
      } catch (dbError) {
        console.error("auth_start_db", String(dbError));
        return redirect(`/?auth=state_failed${returnTail(url.searchParams.get("returnTo"))}`, new Headers(), 302);
      }
      // The state and its cookie live an hour: a visitor who sits on Google's
      // account chooser past 15 minutes must not come home to state_failed.
      const headers = new Headers(); headers.append("Set-Cookie", cookie("sarm_browser", browser, 3600, secure(request))); headers.append("Set-Cookie", `${cookie("shipsite_browser_hint", "1", 3600, secure(request))}; HttpOnly=false`.replace("HttpOnly; ", "").replace("; HttpOnly=false", ""));
      // orq_r1c19cq23g: the sign-in press itself is recorded with the checkout it
      // carries, so a drop between "Sign in" and the payment page is a number in
      // the funnel instead of a guess.
      const signInTarget = localNext(url.searchParams.get("returnTo"));
      try { await recordEvent(env, "signin_requested", { where: signInTarget.startsWith("/api/pay/checkout") ? "checkout" : signInTarget.startsWith("/api/pay/portal") ? "portal" : "site" }); } catch (signInError) { console.error("signin_requested_event", String(signInError)); }
      const params = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: `${url.origin}/api/auth/google/callback`, response_type: "code", scope: "openid email profile", state, prompt: "select_account" }); return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, headers, 302);
    }
    if (path === "/api/auth/google/callback" && request.method === "GET") {
      const state = url.searchParams.get("state"), code = url.searchParams.get("code"), browser = cookies(request).sarm_browser;
      // The destination rides inside the state (everything after the first dot,
      // see the start route): Google returns it even when the sign-in fails, so no
      // failure branch below drops the buyer's checkout — the page's message and
      // its retry link lead straight back to it (orq_r1c19cq23g).
      const carried = (() => {
        const dot = String(state || "").indexOf(".");
        if (dot < 1) return null;
        try {
          const next = localNext(decodeURIComponent(String(state).slice(dot + 1)));
          return next === "/" ? null : next;
        } catch {
          return null;
        }
      })();
      const failureTail = returnTail(carried);
      // orq_r1c19cq23g: every failed sign-in is recorded with its own reason, so
      // Google's refusal (its error page or a redirect_uri_mismatch), a visitor's
      // cancel and a lost state are told apart in the data instead of all reading
      // as "no response". The page's message and its retry link still carry the
      // checkout the buyer pressed.
      const signInFailed = async (reason) => { try { await recordEvent(env, "signin_failed", { reason }); } catch (signInError) { console.error("signin_failed_event", String(signInError)); } };
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) { await signInFailed("not_connected"); return redirect(`/?auth=google_not_connected${failureTail}`); }
      // Google answers a denied consent screen with an error parameter and no
      // code: that is the visitor's own choice, not a failed verification, so
      // it must not read as "Sign-in could not be verified".
      if (url.searchParams.get("error")) { await signInFailed("google_error"); return redirect(`/?auth=cancelled${failureTail}`); }
      if (!state || !code) { await signInFailed("missing_code"); return redirect(`/?auth=state_failed${failureTail}`); }
      const stateHash = await hash(state);
      // orq_r1vk29zz7h: the random state is the unguessable proof on its own
      // (32 random bytes, single use, short-lived), so the sarm_browser cookie
      // condition is belt-and-braces, not the gate. When the cookie is missing
      // (strict privacy settings, Safari ITP) OR present but not the one this
      // state was started with — a second Sign in press overwrote it, another
      // tab raced it, cookie cleanup between start and callback — fall back to
      // the state-only lookup, so the sign-in the visitor started still
      // finishes instead of answering a third ?auth=state_failed.
      const saved = browser
        ? await env.DB.prepare("SELECT * FROM oauth_states WHERE state_hash=? AND browser_hash=? AND consumed_at IS NULL AND expires_at>?").bind(stateHash, await hash(browser), now()).first()
        : null;
      if (!saved && browser) console.error("auth_state_browser_mismatch");
      const match = saved || await env.DB.prepare("SELECT * FROM oauth_states WHERE state_hash=? AND consumed_at IS NULL AND expires_at>?").bind(stateHash, now()).first();
      const headers = new Headers(); headers.append("Set-Cookie", clearCookie("sarm_browser", secure(request)));
      // match is null on this branch, so its next_path was always dropped here:
      // the carried destination is the only copy left.
      if (!match) { await signInFailed("state_unknown"); return redirect(`/?auth=state_failed${failureTail}`, headers); }
      // The stored row is the destination the sign-in started with; the state's
      // own copy covers a row cleaned up mid-flight.
      const nextTail = returnTail(match.next_path && match.next_path !== "/" ? match.next_path : carried);
      await env.DB.prepare("UPDATE oauth_states SET consumed_at=? WHERE state_hash=? AND consumed_at IS NULL").bind(now(), stateHash).run();
      // Every throw in the exchange below (Google's token endpoint, the id
      // token verification, the user upsert, the session insert) goes home as
      // ?auth=google_failed, where the page shows the message and the retry
      // link — never a raw JSON 500 in the middle of a sign-in navigation.
      try {
      const body = new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${url.origin}/api/auth/google/callback`, grant_type: "authorization_code" }); const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body }); if (!tokenResponse.ok) { await signInFailed("token_exchange"); return redirect(`/?auth=google_failed${nextTail}`, headers); }
      const tokens = await tokenResponse.json(); const claims = await verifyGoogle(tokens.id_token, env); const email = String(claims.email || "").toLowerCase(); if (!email || !claims.sub) { await signInFailed("no_email"); return redirect(`/?auth=google_failed${nextTail}`, headers); }
      const existing = await env.DB.prepare("SELECT id FROM users WHERE google_sub=?").bind(claims.sub).first(); const userId = existing?.id || crypto.randomUUID(); await env.DB.prepare("INSERT INTO users (id,google_sub,email,name,picture,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email,name=excluded.name,picture=excluded.picture,updated_at=excluded.updated_at").bind(userId, claims.sub, email, claims.name || null, claims.picture || null, now(), now()).run();
      const session = random(); await env.DB.prepare("INSERT INTO login_sessions (id,token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(), await hash(session), userId, now() + 2592000, now()).run(); headers.append("Set-Cookie", cookie("sarm_session", session, 2592000, secure(request))); headers.append("Set-Cookie", `shipsite_session_hint=1; Path=/; Max-Age=2592000; SameSite=Lax${secure(request) ? "; Secure" : ""}`); // orq_r1c19cq23g: the signed-in buyer lands on the checkout they pressed
// (the stored destination, or the one Google carried in the state), never on
// the home page — one press before the payment page, not a third.
      return redirect(localNext(match.next_path || carried || "/"), headers); } catch (callbackError) { console.error("auth_callback", String(callbackError)); await signInFailed("callback_error"); return redirect(`/?auth=google_failed${nextTail}`, headers); }
    }
    // Standard (unified-broker) sessions first: shipsite_sessions rows written
    // by the platform auth module, token_hash = SHA-256 hex of the
    // shipsite_session cookie token. Legacy login_sessions still answer below.
    if (path === "/api/auth/me" && request.method === "GET") {
      const standard = await standardSession(request, env);
      if (standard) {
        const grant = await standardAccountGrant(env, standard.user_sub, standard.user_email);
        let userId = null, name = null, picture = null;
        try { const u = await env.DB.prepare("SELECT id, name, picture FROM users WHERE google_sub=? LIMIT 1").bind(standard.user_sub).first(); if (u) { userId = u.id; name = u.name; picture = u.picture; } } catch { /* no users table match for a bridge-only visitor */ }
        if (name == null && picture == null) { try { const ident = await env.DB.prepare("SELECT name, picture FROM shipsite_auth_identities WHERE LOWER(email)=LOWER(?) ORDER BY updated_at_ms DESC LIMIT 1").bind(standard.user_email || "").first(); if (ident) { name = ident.name; picture = ident.picture; } } catch { /* identities table not created yet */ } }
        return json({ signedIn: true, user: { id: userId, email: standard.user_email, name, picture }, plan: grant?.tier || "free", subscription: !!grant });
      }
      const user = await currentUser(request, env); if (!user) return json({ signedIn: false }, 401); return json({ signedIn: true, user: { id: user.id, email: user.email, name: user.name, picture: user.picture }, plan: user.plan, subscription: user.subscription }); }
    // Sign-out covers both session kinds: the standard shipsite_sessions row
    // (SHA-256 hex token_hash) and the legacy login_sessions row, clearing
    // shipsite_session, shipsite_session_hint and sarm_session. Browser
    // navigation gets 303 to /, fetch gets JSON.
    if (path === "/api/auth/logout" && (request.method === "POST" || request.method === "GET")) {
      if (request.method === "POST" && !sameOrigin(request, url)) return error("forbidden", 403, "Sign out from this site.");
      const headers = new Headers();
      const standardToken = cookies(request).shipsite_session;
      if (standardToken && env.DB) { try { const stdBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(standardToken)); const stdHash = [...new Uint8Array(stdBytes)].map((b) => b.toString(16).padStart(2, "0")).join(""); await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash=?").bind(stdHash).run(); } catch { /* shipsite_sessions table not created yet */ } }
      const token = cookies(request).sarm_session;
      if (token && env.DB) { try { await env.DB.prepare("DELETE FROM login_sessions WHERE token_hash=?").bind(await hash(token)).run(); } catch { /* legacy table */ } }
      const secureTail = secure(request) ? "; Secure" : "";
      headers.append("Set-Cookie", clearCookie("sarm_session", secure(request)));
      headers.append("Set-Cookie", `shipsite_session=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax${secureTail}`);
      headers.append("Set-Cookie", `shipsite_session_hint=; Path=/; Max-Age=0; SameSite=Lax${secureTail}`);
      if (request.method === "GET" || ((request.headers.get("Accept") || "").includes("text/html") && request.headers.get("X-Requested-With") !== "fetch")) return redirect("/", headers);
      return new Response(JSON.stringify({ ok: true }), { headers }); }
    if (path === "/api/pay/plan" && request.method === "GET") {
      // site-outcome:checkout-plan-limits: every caller gets the limits of
      // their own plan (the free one when signed out), from the same numbers
      // /api/mix/batch enforces — never null.
      const user = await currentUser(request, env);
      const plan = user?.plan || "free";
      // monetization:entitlement-unmeasured: each entitlement the plans sell is a
  // named number here, so GET /api/pay/plan reports what Pro actually delivers
  // and the pricing page and paywalls quote the same figures.
  // PL011: one entitlement per product-job (orq_rmzl9og1wy): the free plan runs a
  // single mix at a time with no saved settings; Pro batches 10 files, keeps 30
  // settings on the device and runs 100 batch exports a month; no plan changes
  // the rendered audio (every tier gets the same WAV render and export).
  const PLAN_LIMITS = { free: { batchMaxFiles: 1, savedPresets: 0, monthlyBatchExports: 0, faster: false, standardWav: true }, pro: { batchMaxFiles: 10, savedPresets: 30, monthlyBatchExports: 100, faster: false, standardWav: true }, "pro-year": { batchMaxFiles: 10, savedPresets: 30, monthlyBatchExports: 100, faster: false, standardWav: true } };
  const PLAN_ENTITLEMENTS = (l) => ({
    "Files per batch export": l.batchMaxFiles,
    "Presets saved on this device": l.savedPresets,
    "Batch exports per month": l.monthlyBatchExports,
  });
      const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.free; const entitlements = PLAN_ENTITLEMENTS(limits);
      const connected = !!stripeKey(env) && !!priceFor(env, "pro") && !!priceFor(env, "pro-year");
      // Public comparison limits are not grants. Only a verified session gets account fields.
      const plans = Object.entries(PLAN_LIMITS).map(([tier, values]) => ({
        tier, features: PLAN_ENTITLEMENTS(values), ...values,
      }));
      if (!user) return json({ paid: false, plan: "free", limits: PLAN_LIMITS.free, plans });
      return json({ signedIn: true, configured: connected, plan, subscription: user.subscription, limits, entitlements, tiers: [{ id: "pro", name: "Pro monthly", price_usd: 4.99, interval: "month", limits: PLAN_LIMITS.pro }, { id: "pro-year", name: "Pro yearly", price_usd: 49.9, interval: "year", limits: PLAN_LIMITS["pro-year"] }], plans });
    }
    if (path === "/api/pay/status" && request.method === "GET") { const key = stripeKey(env); return json({ keysBound: !!key, mode: key?.startsWith("sk_live_") || key?.startsWith("rk_live_") ? "live" : "test" }); }
    if (path === "/api/pay/checkout" && request.method === "GET") {
      // site-outcome:checkout-sign-in-return: the tier is checked first, and a
      // signed-out buyer is sent to sign in carrying this same checkout as the
      // return address, so the purchase continues without a second press.
      const tier = url.searchParams.get("tier") || url.searchParams.get("plan"); if (!PRICES[tier]) return redirect("/pricing/?checkout=invalid_tier"); try { await recordEvent(env, "checkout", { plan: tier, via: url.searchParams.get("via") || "pricing" }); } catch (checkoutEventError) { console.error("checkout_event", String(checkoutEventError)); }
      // orq_r1c19cq23g: a checkout that stops before the payment page is recorded
      // with its reason (signed out, provider not configured), so "opened" and
      // "blocked" are both visible in the funnel.
      const user = await currentUser(request, env); if (!user) { try { await recordEvent(env, "checkout_error", { reason: "sign_in_required", tier }); } catch (checkoutError) { console.error("checkout_error_event", String(checkoutError)); } return redirect(`/?auth=required&returnTo=${encodeURIComponent(`/api/pay/checkout?plan=${tier}`)}`); }
      if (!stripeKey(env) || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) { try { await recordEvent(env, "checkout_error", { reason: "not_configured", tier }); } catch (checkoutError) { console.error("checkout_error_event", String(checkoutError)); } await recordCheckoutRecovery(env, { accountId: user.id, email: user.email, tier, providerOrderId: null, resumeUrl: null, expiresAt: now() + RECOVERY_WINDOW_SECONDS, status: "abandoned" }); return redirect("/pricing/?checkout=unavailable"); }
      if (user.subscription) return redirect(`/api/pay/portal?tier=${tier}`); const price = priceFor(env, tier); if (!price) return error("price_not_configured", 503, "This price is not configured."); if (!sameOrigin(request, url)) return error("forbidden", 403, "Start checkout from this site."); const cycle = tier === "pro-year" ? "yearly" : "monthly"; const via = url.searchParams.get("via") || "pricing"; await recordEvent(env, "upgrade_click", { via }); await recordEvent(env, "checkout_started", { via, cycle });
      // Reopen only a usable Stripe session for the selected tier in this environment.
      const pending = await env.DB.prepare("SELECT * FROM orders WHERE account_id=? AND tier=? AND status='pending' AND created_at>? ORDER BY created_at DESC").bind(user.id, tier, now() - 1800).first();
      const live = /^(sk|rk)_live_/.test(stripeKey(env) || "");
      if (pending?.provider_order_id?.startsWith(live ? "cs_live_" : "cs_test_")) {
        const session = await stripe(env, "/v1/checkout/sessions/" + encodeURIComponent(pending.provider_order_id)).catch(() => null);
        if (session?.status === "open" && session.url && session.expires_at > now() && session.livemode === live && session.cancel_url === url.origin + "/pricing/?checkout=cancelled") {
          await recordCheckoutRecovery(env, { accountId: user.id, email: user.email, tier, providerOrderId: session.id, resumeUrl: session.url, expiresAt: session.expires_at });
          return redirect(session.url);
        }
      }
      // One order id binds the orders row, the checkout session and its
      // subscription metadata together, so a signed event can be joined to
      // this exact row (owner-accounts.md). payment_intent_data carries the
      // same metadata only in payment mode: Stripe rejects it on a
      // subscription checkout, which is the only mode this site opens.
      const orderId = crypto.randomUUID();
      const idem = `order-${orderId}`;
      const params = new URLSearchParams({ mode: "subscription", "line_items[0][price]": price, "line_items[0][quantity]": "1", success_url: `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${url.origin}/pricing/?checkout=cancelled`, client_reference_id: user.id, customer_email: user.email, "metadata[account_id]": user.id, "metadata[tier]": tier, "metadata[order_id]": orderId, "metadata[shipsite_project_id]": env.SHIPSITE_PROJECT_ID || "", "metadata[shipsite_tier_id]": tier, "subscription_data[metadata][account_id]": user.id, "subscription_data[metadata][tier]": tier, "subscription_data[metadata][order_id]": orderId, "subscription_data[metadata][shipsite_project_id]": env.SHIPSITE_PROJECT_ID || "", "subscription_data[metadata][shipsite_tier_id]": tier, "consent_collection[promotions]": "auto", "after_expiration[recovery][enabled]": "true", expires_at: String(now() + RECOVERY_WINDOW_SECONDS) });
      if (params.get("mode") === "payment") { params.set("payment_intent_data[metadata][order_id]", orderId); params.set("payment_intent_data[metadata][shipsite_project_id]", env.SHIPSITE_PROJECT_ID || ""); params.set("payment_intent_data[metadata][shipsite_tier_id]", tier); }
      const session = await stripe(env, "/v1/checkout/sessions", { method: "POST", body: params }, idem);
      await env.DB.prepare("INSERT INTO orders (id,provider,mode,idempotency_key,account_id,provider_order_id,tier,amount_usd,status,checkout_url,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(orderId, "stripe", live ? "live" : "test", idem, user.id, session.id, tier, PRICES[tier].amount / 100, "pending", session.url, now(), now()).run();
      await recordCheckoutRecovery(env, { accountId: user.id, email: user.email, tier, providerOrderId: session.id, resumeUrl: session.url, expiresAt: Number(session.expires_at) || now() + RECOVERY_WINDOW_SECONDS });
      return redirect(session.url);
    }
    if (path === "/api/pay/return" && request.method === "GET") { const user = await currentUser(request, env); if (!user) return error("unauthorized", 401, "Sign in to view your purchase."); const id = url.searchParams.get("session_id"); if (!id) return redirect("/pricing/?checkout=invalid"); const order = await env.DB.prepare("SELECT * FROM orders WHERE provider_order_id=? AND account_id=?").bind(id, user.id).first(); if (!order) return error("order_not_found", 404, "That checkout does not belong to this account."); const session = await stripe(env, `/v1/checkout/sessions/${id}`); if (session.payment_status === "paid") return redirect("/pricing/?checkout=processing"); return redirect("/pricing/?checkout=processing"); }
    if (path === "/api/pay/portal" && request.method === "GET") { const user = await currentUser(request, env); if (!user) { const accept = request.headers.get("Accept") || ""; if (accept.includes("text/html") && request.headers.get("X-Requested-With") !== "fetch") return redirect(`/?auth=required&returnTo=${encodeURIComponent("/api/pay/portal")}`); return error("unauthorized", 401, "Sign in to manage your subscription."); } if (!user.subscription) return redirect("/pricing/"); const grant = await env.DB.prepare("SELECT provider_customer_id FROM plan_grants WHERE user_id=? AND active=1").bind(user.id).first(); const portal = await stripe(env, "/v1/billing_portal/sessions", { method: "POST", body: new URLSearchParams({ customer: grant.provider_customer_id, return_url: `${url.origin}/pricing/` }) }); return redirect(portal.url); }
    // Conversion check step 8 — Recovery (owner request orq_r18feipf1l): the
    // returning visitor sees the plan they left, at the contract's price, with
    // the provider's real deadline; pressing it is the consent, once per checkout.
    if (path === "/api/pay/recovery" && request.method === "GET") {
      const user = await currentUser(request, env);
      if (!user) return json({ recovery: null });
      const counts = await env.DB.prepare("SELECT SUM(CASE WHEN status IN ('open','abandoned') THEN 1 ELSE 0 END) AS abandoned, SUM(CASE WHEN status='recovered' THEN 1 ELSE 0 END) AS recovered FROM checkout_recoveries").first();
      const row = await env.DB.prepare("SELECT * FROM checkout_recoveries WHERE account_id=? AND dismissed_at IS NULL AND status IN ('open','abandoned') ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
      if (!row || user.subscription || !(row.resume_url || stripeKey(env))) return json({ recovery: null, counts });
      if (!row.offered_at) await env.DB.prepare("UPDATE checkout_recoveries SET offered_at=?, updated_at=? WHERE id=? AND offered_at IS NULL").bind(now(), now(), row.id).run();
      await recordEvent(env, "recovery_offered", { tier: row.tier }, `evs_${await hash16(row.id + ":recovery_offered")}`);
      return json({ recovery: { id: row.id, tier: row.tier, plan_label: planLabel(row.tier), price_label: priceLabel(row.tier), expires_at: Number(row.expires_at) || 0, resume_url: row.resume_url || null, consented: !!row.consent }, counts });
    }
    if (path === "/api/pay/recovery/dismiss" && request.method === "POST") {
      if (!sameOrigin(request, url)) return error("forbidden", 403, "Dismiss this checkout from this site.");
      const user = await currentUser(request, env);
      if (!user) return error("unauthorized", 401, "Sign in to change this checkout.");
      let body = {}; try { body = await request.json(); } catch { body = {}; }
      const id = String(body?.id || "");
      const row = await env.DB.prepare("SELECT id FROM checkout_recoveries WHERE id=? AND account_id=?").bind(id, user.id).first();
      if (!row) return error("not_found", 404, "That checkout does not belong to this account.");
      await env.DB.prepare("UPDATE checkout_recoveries SET status='dismissed', dismissed_at=?, updated_at=? WHERE id=? AND account_id=?").bind(now(), now(), id, user.id).run();
      await recordEvent(env, "recovery_dismissed", {}, `evs_${await hash16(id + ":recovery_dismissed")}`);
      return json({ ok: true });
    }
    if (path === "/api/pay/recovery/resume" && request.method === "GET") {
      const user = await currentUser(request, env);
      if (!user) return redirect(`/?auth=required&returnTo=${encodeURIComponent("/api/pay/recovery/resume")}`);
      const row = await env.DB.prepare("SELECT * FROM checkout_recoveries WHERE account_id=? AND dismissed_at IS NULL AND status IN ('open','abandoned') ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
      if (!row) return redirect("/pricing/");
      // The buyer's own press is the consent the plan asks for: one recovery per checkout.
      await env.DB.prepare("UPDATE checkout_recoveries SET consent=1, resumed_at=COALESCE(resumed_at,?), status='resumed', updated_at=? WHERE id=?").bind(now(), now(), row.id).run();
      await recordEvent(env, "recovery_resumed", { tier: row.tier, consented: true }, `evs_${await hash16(row.id + ":recovery_resumed")}`);
      const live = row.resume_url && Number(row.expires_at) > now();
      if (live) return redirect(row.resume_url);
      // A provider session past its own deadline is dead ("session expired"): it
      // is never reused, the same tier is opened again so the returning buyer
      // still lands on the very plan they left.
      if (stripeKey(env)) return redirect(`/api/pay/checkout?plan=${encodeURIComponent(row.tier)}&via=recovery`);
      return redirect("/pricing/");
    }
    if (path === "/api/pay/webhook" && request.method === "POST") { const secret = env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_WEBHOOK_SECRET : env.PAYMENT_TEST_WEBHOOK_SECRET; if (!secret) return error("webhook_not_configured", 503, "Webhook verification is not configured."); const signature = request.headers.get("Stripe-Signature"); if (!signature) return error("invalid_signature", 400, "Missing Stripe signature."); const raw = await request.text(); const parts = Object.fromEntries(signature.split(",").map(x => x.split("="))); if (!parts.t || !parts.v1 || Math.abs(now() - Number(parts.t)) > 300) return error("invalid_signature", 400, "Expired Stripe signature."); const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]); const expected = b64(await crypto.subtle.sign("HMAC", key, encoder.encode(`${parts.t}.${raw}`))).replaceAll("-", "+").replaceAll("_", "/"); const supplied = parts.v1; if (expected.length !== supplied.length || expected.split("").some((c, i) => c !== supplied[i])) return error("invalid_signature", 400, "Invalid Stripe signature."); const event = JSON.parse(raw); if ((env.SHIPSITE_ENVIRONMENT === "production") !== !!event.livemode) return error("wrong_mode", 400, "Wrong Stripe event mode."); const outcome = await fulfillStripeEvent(event, env); if (!outcome) return error("fulfillment_failed", 503, "The event could not be recorded."); return json(outcome); }
    if (path === "/api/mix/batch" && request.method === "POST") { if (!sameOrigin(request, url)) return error("forbidden", 403, "Use this site for batch checks."); const user = await currentUser(request, env); const limit = user?.plan === "pro" || user?.plan === "pro-year" ? 100 : 0; if (user?.plan === "pro" || user?.plan === "pro-year") await recordEvent(env, "first_paid_use", { plan: user.plan }, `evs_${await hash16(user.id + ":first_paid_use")}`); return json({ ok: true, filesRenderedLocally: true, uploads: false, quota: { limit, used: 0, remaining: limit, plan: user?.plan || "free" } }); }
    if (path === "/api/_site/events" && request.method === "POST") {
      // Per visitor: QA's visit header when it sends one, the visitor's IP otherwise.
      const visit = request.headers.get("x-shipsite-qa-visit");
      if (!await rateLimit(env, request, `events${visit ? `:${visit}` : ""}`, 2000, 3600)) return error("rate_limited", 429, "Too many events from this visitor. Try again later.");
      let body; try { body = await request.json(); } catch { return error("invalid_input", 400, "Send the event as JSON."); }
      const name = String(body.name || "");
      if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return error("invalid_name", 400, "Unknown event name.");
      // The payment funnel's verified moments are recorded by the Worker itself; a browser may not claim them.
      if (["purchase", "refund", "checkout_started", "checkout_completed", "checkout_expired", "checkout_abandoned", "checkout_recovered", "recovery_offered", "recovery_dismissed", "recovery_resumed", "first_paid_use"].includes(name)) return error("forbidden", 400, "This event is recorded by the Worker itself.");
      const props = {};
      if (body.props && typeof body.props === "object" && !Array.isArray(body.props)) for (const [key, value] of Object.entries(body.props)) if (key.length <= 40 && ["string", "number", "boolean"].includes(typeof value)) props[key] = value;
      const pagePath = typeof body.path === "string" && body.path.startsWith("/") ? body.path.slice(0, 256) : "/";
      // Aggregate mode sends no visit id, but the column exists for it (owner-accounts.md "Events").
      const sid = typeof body.sid === "string" ? body.sid.slice(0, 64) : null;
      await env.DB.prepare("INSERT INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,?)").bind(`evt_${hex16()}`, name, pagePath, Object.keys(props).length ? JSON.stringify(props) : null, new Date().toISOString(), sid).run();
      if (Math.random() < 0.01) await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?").bind(new Date(Date.now() - 90 * 86400000).toISOString()).run();
      return json({ ok: true });
    }
    if (path === "/api/_site/contact" && request.method === "POST") { if (!sameOrigin(request, url)) return error("forbidden", 403, "Send this form from the contact page."); if (!await rateLimit(env, request, "contact", 20, 3600)) return error("rate_limited", 429, "Too many messages. Please try again later."); const contentType = request.headers.get("Content-Type") || ""; let body; if (contentType.includes("application/json")) body = await request.json(); else body = Object.fromEntries((await request.formData()).entries()); const name = String(body.name || "").trim().slice(0, 120); const email = String(body.email || "").trim(); const message = String(body.message || "").trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || message.length < 1 || message.length > 6000) return error("invalid_input", 400, "Enter a valid email and a message up to 6000 characters."); const id = crypto.randomUUID(), createdAt = new Date().toISOString(); const msgId = `msg_${hex16()}`; const msgPayload = JSON.stringify({ name, email, message }); let formPath = "/contact/"; try { const ref = new URL(request.headers.get("Referer") || "", url.origin); if (ref.origin === url.origin && ref.pathname.startsWith("/")) formPath = ref.pathname.slice(0, 200); } catch { /* no usable referer */ } await env.DB.prepare("INSERT INTO shipsite_contact_messages (id,email,message,path,payload,created_at) VALUES (?,?,?,?,?,?)").bind(msgId, email, message, formPath, msgPayload, now()).run(); return json({ ok: true, id, createdAt }); }
    if (path.startsWith("/api/pay/")) return error("not_connected", 503, "This billing route is not available."); return error("not_found", 404, "That API route does not exist.");
  } catch (e) { console.error("api_error", path, e instanceof Error ? e.stack : String(e)); return error("request_failed", 500, "The request could not be completed. Please try again."); }
}
