"use client";

// The homepage's half of the sign-in return flow (owner request orq_r1y1tgig94).
// backend/api.mjs answers a signed-out checkout or billing-portal request with
// 303 → /?auth=required&returnTo=<the api path>; until now nothing read those
// params, so the visitor landed on the home page with no prompt and no way on.
// This handler shows the prompt at once, and its Sign in with Google control
// carries the same returnTo, so the checkout or portal the visitor asked for
// completes right after sign-in without a second click on Subscribe.
// Sign-in failures (?auth=state_failed, google_failed, not_configured,
// google_not_connected) get a plain-English message and a retry link instead
// of a silent trip back home. The account area's signed-in behaviour (avatar,
// Manage subscription, Sign out) is unchanged, and a signed-in visitor is
// never sent into a redirect loop.

import { useEffect, useRef, useState } from "react";
import { refreshAccount, accountNow } from "./AccountArea";
import { authReturnAction, withoutAuthParams, AUTH_RETURN_STORE_KEY, failureActionWithStoredReturnTo } from "../lib/auth-return.mjs";

type Notice = { message: string; startUrl: string };

export default function AuthReturnHandler() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const ran = useRef(false);
  const loginStarted = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    let action = authReturnAction(window.location.search);
    if (!action) return;
    if (action.kind === "required") {
      // The destination rides along in sessionStorage too: a failure later in
      // the round trip (a lost cookie, a callback the backend cannot carry it
      // through) still retries into the same checkout or portal.
      if (action.returnTo) sessionStorage.setItem(AUTH_RETURN_STORE_KEY, action.returnTo);
      else sessionStorage.removeItem(AUTH_RETURN_STORE_KEY);
    } else {
      if (!action.returnTo) {
        const auth = new URLSearchParams(window.location.search).get("auth");
        const restored = auth ? failureActionWithStoredReturnTo(auth, sessionStorage.getItem(AUTH_RETURN_STORE_KEY)) : null;
        if (restored) action = restored;
      }
      sessionStorage.removeItem(AUTH_RETURN_STORE_KEY);
      // A failure: keep the visitor here with the message and the retry link;
      // the temporary params leave the address bar, the action stays in the link.
      window.history.replaceState(null, "", withoutAuthParams(window.location.href));
      setNotice({ message: action.message, startUrl: action.startUrl });
      return;
    }
    setNotice({ message: action.message, startUrl: action.startUrl });
    // Reuse the header check. A late session response must never replace
    // a native navigation that the visitor has already started.
    const destination = action.returnTo ?? "/";
    void refreshAccount().then(() => {
      if (!loginStarted.current && accountNow().status === "signed-in") {
        window.location.replace(destination);
      }
    });
  }, []);

  if (!notice) return null;
  return (
    <div className="auth-notice" role="status">
      <p className="auth-notice-text">{notice.message}</p>
      <a onClick={() => { loginStarted.current = true; }} className="auth-notice-link" href={notice.startUrl} data-shipsite-google-login="true">
        Sign in with Google
      </a>
    </div>
  );
}
