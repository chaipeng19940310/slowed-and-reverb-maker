// The homepage's half of the sign-in return flow (owner request orq_r1y1tgig94).
// backend/api.mjs sends a signed-out visitor who asked for checkout or the
// billing portal to /?auth=required&returnTo=<the api path>, and answers a
// failed Google sign-in with /?auth=state_failed, google_failed,
// not_configured, google_not_connected or rate_limited. The AuthReturnHandler component
// reads those params through this module: it shows the prompt and sends the
// browser on to /api/auth/google/start with the same returnTo, so the action
// the visitor asked for completes right after sign-in.
// Plain JS so the build's tests (scripts/test-auth-return.mjs) and the client
// component share one source of truth.

/**
 * The localNext rule of backend/api.mjs, mirrored: an internal path starts
 * with one slash ("//" would leave the origin), never holds a backslash, and
 * is capped at 500 characters. Anything else is refused (null) so a crafted
 * link can never send the visitor to another site.
 * @param {unknown} value
 * @returns {string | null}
 */
export function safeReturnTo(value) {
  return typeof value === "string" && /^\/(?!\/)/.test(value) && !value.includes("\\") ? value.slice(0, 500) : null;
}

/** @param {string | null} returnTo */
function requiredMessage(returnTo) {
  return returnTo && returnTo.startsWith("/api/pay/portal")
    ? "Sign in with Google to manage your subscription."
    : "Sign in with Google to continue to checkout.";
}

const FAILURE_MESSAGES = {
  state_failed: "Sign-in could not be verified. Please try again.",
  cancelled: "Sign-in was cancelled before it finished. Press Sign in with Google to try again.",
  google_failed: "Google sign-in did not complete. Please try again.",
  not_configured: "Google sign-in is not available right now. Please try again later.",
  google_not_connected: "Google sign-in is not connected yet. Please try again later.",
  rate_limited: "Too many sign-in attempts just now. Please wait a few minutes and try again.",
};

/**
 * What the homepage does with ?auth=…&returnTo=…:
 * - kind "required": show the prompt and send the browser to startUrl (Google
 *   sign-in carrying returnTo);
 * - kind "failed" / "unavailable": show the message and the retry link, never
 *   redirect;
 * - null: nothing to do (a normal visit, or auth=success, which the account
 *   area already reflects).
 * @param {string} search window.location.search
 * @returns {{ kind: "required" | "failed" | "unavailable", returnTo: string | null, startUrl: string, message: string } | null}
 */
export function authReturnAction(search) {
  if (typeof search !== "string" || !search) return null;
  let params;
  try {
    params = new URLSearchParams(search);
  } catch {
    return null;
  }
  const auth = params.get("auth");
  if (!auth) return null;
  const returnTo = safeReturnTo(params.get("returnTo"));
  const startUrl = `/api/auth/google/start${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
  if (auth === "required") return { kind: "required", returnTo, startUrl, message: requiredMessage(returnTo) };
  if (Object.prototype.hasOwnProperty.call(FAILURE_MESSAGES, auth)) {
    const kind = auth === "state_failed" || auth === "google_failed" || auth === "cancelled" ? "failed" : "unavailable";
    return { kind, returnTo, startUrl, message: FAILURE_MESSAGES[auth] };
  }
  return null;
}

/**
 * The address bar without the temporary auth params. The action they carried
 * is not lost: it lives on in the startUrl the notice's link points to (and,
 * for kind "required", in the redirect the handler has already started).
 * @param {string} href window.location.href
 * @returns {string}
 */
export function withoutAuthParams(href) {
  const url = new URL(href);
  url.searchParams.delete("auth");
  url.searchParams.delete("returnTo");
  return `${url.pathname}${url.search}${url.hash}`;
}

/** sessionStorage key the handler keeps the pending returnTo under, so a
 *  failure that arrives home without one (a lost state cookie, a callback the
 *  backend could not carry it through) still retries into the action the
 *  visitor first asked for. */
export const AUTH_RETURN_STORE_KEY = "shipsite:auth-return";

/** A failure action rebuilt with the stored destination, or null when the
 *  stored value is missing or unsafe (the action then stays as the URL
 *  carried it). The same safeReturnTo rules apply to storage as to the URL. */
export function failureActionWithStoredReturnTo(auth, stored) {
  const ret = safeReturnTo(stored);
  return ret ? authReturnAction(`?auth=${auth}&returnTo=${encodeURIComponent(ret)}`) : null;
}
