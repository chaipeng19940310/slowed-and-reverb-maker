// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
import { handleApi, fulfillStripeEvent } from "./backend/api.mjs";
import { handleShipsiteAuth } from "./lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "./lib/shipsite-relay.mjs";

const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - The www twin of the configured site host (www.example.com <->
//   example.com), or null when the request host is not the twin. The alias is
//   owned by publicHostRedirect after the custom routes, so the broad
//   canonical rule must not move it first: that rule would redirect an API,
//   payment or auth path and a POST on the alias before they can be declined.
export function twinHostnameFor(requestUrl, siteUrl) {
  let url, site;
  try { url = new URL(requestUrl); site = new URL(siteUrl); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const siteHost = site.hostname.toLowerCase();
  const twin = siteHost.startsWith("www.") ? siteHost.slice(4) : "www." + siteHost;
  return host === twin ? twin : null;
}

// - The alias host (www <-> apex of NEXT_PUBLIC_SITE_URL) is moved to the
//   canonical one, but only for a clean GET or HEAD of a static public page:
//   never an API, payment, auth, webhook or admin path, never a non-GET
//   method, and never a URL carrying an OAuth or checkout parameter (code,
//   token, state, session_id), which may be mid-flow. Anything uncertain — a
//   non-https or port-bearing site URL, a bare single-label or hosting
//   hostname (workers.dev, pages.dev, localhost), or a request on plain http
//   or with a port — is skipped, and the preview never redirects at all.
export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// - A public hashed stylesheet (/–next/static/css/…, /__shipsite/static/…)
//   that a stale cached HTML still names is recovered from the edge cache
//   when the current build no longer ships it (production 404 only), and a
//   freshly served one is kept there for that recovery. Every guard fails
//   open: preview, non-GET, query strings, Authorization or Range requests
//   and anything but a text/css 200 are passed through untouched, and a
//   missing or failing cache never blocks asset delivery.
export async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - Search engines must see one host. A production Worker reached on its
//   *.workers.dev address while NEXT_PUBLIC_SITE_URL names the site's own
//   domain answers every request with a 301 to the same path and query on
//   that domain (308 for other methods, like the https redirect), so a later
//   domain connection moves visitors and ranking to it instead of leaving a
//   second live copy. The preview, localhost and a production Worker whose
//   NEXT_PUBLIC_SITE_URL is still its own workers.dev host never redirect.
export function canonicalHostRedirectFor(requestUrl, environment, siteUrl) {
  if (environment !== "production" || !siteUrl) return null;
  let url, target;
  try {
    url = new URL(requestUrl);
    target = new URL(siteUrl);
  } catch { return null; }
  if (target.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  const targetHost = target.hostname.toLowerCase();
  if (host === targetHost || host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  // The twin alias is left to publicHostRedirect after the custom routes
  // (see twinHostnameFor): only a clean GET of a static public page moves.
  if (host === twinHostnameFor(requestUrl, siteUrl)) return null;
  target.pathname = url.pathname;
  target.search = url.search;
  target.hash = url.hash;
  return target.toString();
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// The platform mounts return their own Responses; they still carry the same
// transport headers every other answer sends (HSTS, nosniff, preview noindex).
function hardenedResponse(env, response) {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  if (env.SHIPSITE_ENVIRONMENT === "preview") headers.set("X-Robots-Tag", "noindex, nofollow");
  return new Response(response.body, { status: response.status, headers });
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const canonicalUrl = canonicalHostRedirectFor(request.url, env.SHIPSITE_ENVIRONMENT, env.NEXT_PUBLIC_SITE_URL);
    if (canonicalUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: canonicalUrl, "Cache-Control": "public, max-age=3600" } });
    // Platform sign-in and Stripe relay mounts: each module answers only its own
    // routes (the auth module owns /api/auth/config, /api/auth/google/start and
    // /api/auth/google/callback when the bridge pair is bound; the relay owns
    // /api/pay/relay) and returns null for everything else, so /api/auth/me,
    // /api/auth/logout and /api/pay/webhook still reach the site's own handlers
    // in backend/api.mjs below.
    const authResponse = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID });
    if (authResponse) return hardenedResponse(env, authResponse);
    const relayResponse = await handleShipsiteRelay(request, env, { projectId: env.SHIPSITE_PROJECT_ID, fulfill: (event, e) => fulfillStripeEvent(event, e) });
    if (relayResponse) return hardenedResponse(env, relayResponse);
    if (new URL(request.url).pathname.startsWith("/api/")) {
      // A route asked for with a trailing slash (/api/pay/checkout/) answers
      // the same route in memory, not a redirect: API paths are matched
      // exactly, and QA's CTA check fetches both forms.
      const apiUrl = new URL(request.url);
      apiUrl.pathname = apiUrl.pathname.replace(/\/+$/, "") || "/";
      const apiResponse = await handleApi(request, env, apiUrl);
      const apiHeaders = new Headers(apiResponse.headers);
      apiHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      apiHeaders.set("X-Content-Type-Options", "nosniff");
      if (env.SHIPSITE_ENVIRONMENT === "preview") apiHeaders.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(apiResponse.body, { status: apiResponse.status, headers: apiHeaders });
    }
    // The alias host moves only static public pages, after the custom routes
    // above: API, payment, sign-in and webhook paths keep answering on the
    // host they were called on, and the preview never redirects.
    const aliasUrl = publicHostRedirect(request, env);
    if (aliasUrl) return new Response(null, { status: httpsRedirectStatus(request.method),
      headers: { Location: aliasUrl, "Cache-Control": "public, max-age=3600" } });
    const response = await env.ASSETS.fetch(request);
    // Recover a hashed stylesheet the current build no longer ships from the
    // edge cache, and keep a fresh one there for that recovery (production
    // GETs of public hashed css only). Awaited before the headers below are
    // built, so a restored response is the one they are applied to.
    const retained = await retainedStyle(request, response, env, ctx);
    const headers = new Headers(retained.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, retained.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(retained.status);
    return new Response(retained.body, { status, statusText: status === retained.status ? retained.statusText : "Permanent Redirect", headers });
  },
  // Domain mail: forward to the owner first, then keep a copy for the Studio inbox.
  async email(message, env, ctx) {
    let forwarded = true;
    try { await message.forward(env.SHIPSITE_MAIL_FORWARD_TO); } catch (error) { forwarded = false; console.warn("mail_forward_failed", String(error)); }
    let raw = "";
    try {
      const reader = message.raw.getReader();
      const parts = [];
      let size = 0;
      while (size < 65536) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        size += value.byteLength;
      }
      reader.cancel().catch(() => {});
      const bytes = new Uint8Array(Math.min(size, 65536));
      let at = 0;
      for (const part of parts) {
        const take = part.subarray(0, bytes.length - at);
        bytes.set(take, at);
        at += take.length;
        if (at >= bytes.length) break;
      }
      raw = new TextDecoder().decode(bytes);
    } catch {}
    const attachments = [...raw.matchAll(/filename\*?=(?:"([^"]{1,200})"|([^;\r\n]{1,200}))/gi)].map((m) => (m[1] || m[2]).trim()).slice(0, 20);
    const keep = (async () => {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT)").run();
      await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
        .bind("msg_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16), "mail:" + message.to,
          JSON.stringify({ channel: "email", from: message.from, to: message.to, forwarded, attachments, raw }), new Date().toISOString())
        .run();
    })();
    if (forwarded) { ctx.waitUntil(keep.catch((error) => console.warn("mail_copy_failed", String(error)))); return; }
    try { await keep; } catch (error) { console.warn("mail_copy_failed", String(error)); message.setReject("Temporary delivery failure, please try again later"); }
  },
};
