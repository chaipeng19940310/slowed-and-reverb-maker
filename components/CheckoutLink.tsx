"use client";

/*
 * A paid control's press is the checkout's own first step (repair 2026-12-10,
 * growth record strat-2026-12-10-0c714cbc: 28 paywall presses, 2 purchases).
 * A signed-out visitor who pressed "Get Pro" used to be thrown off the paywall
 * to the home page's sign-in notice and had to press "Sign in with Google" a
 * second time before the checkout could start — that second press is the step
 * between "clicked buy" and "paying" where visitors stalled.
 *
 * Now the press itself starts the sign-in checkout needs (Google, carrying this
 * very checkout as its return address), so the buyer lands on the payment page
 * as soon as the sign-in finishes: one press, no detour, and their place on the
 * tool page is never lost. The press waits for the account probe when it is
 * still in flight, so a fast click cannot slip back into the round trip.
 *
 * The home-page notice keeps working for every other entry (the billing portal,
 * a stale link, a failed sign-in), and the anchor keeps its straight-to-checkout
 * href and its data-shipsite-checkout marks: without JavaScript, or when the
 * account probe itself fails, the press still reaches /api/pay/checkout, whose
 * signed-out branch records the step and shows the sign-in notice (owner
 * request orq_r1adbqk817).
 */

import { useCallback, useEffect, useRef } from "react";
import type { AnchorHTMLAttributes, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { track } from "@/lib/analytics";

type Press = ReactMouseEvent<HTMLAnchorElement>;

/** The pricing contract's billing cycle for a tier id. */
const cycleOf = (tier: string) => (tier === "pro-year" ? "yearly" : "monthly");

/** How long a press waits for the account probe before letting the server decide. */
const PROBE_WAIT_MS = 1500;

/** The sign-in checkout needs, carrying the checkout as the return address. */
export function signInToCheckout(href: string) {
  return `/api/auth/google/start?returnTo=${encodeURIComponent(href)}`;
}

/**
 * The funnel's "Opened checkout" step, recorded on the press itself, plus the
 * hand-off into sign-in for a visitor the account probe found signed out.
 * The returned function is an anchor's onClick.
 */
export function useCheckoutPress() {
  /** Resolves to true (signed in), false (signed out) or null (the probe failed). */
  const account = useRef<Promise<boolean | null> | null>(null);

  useEffect(() => {
    account.current = fetch("/api/auth/me", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      cache: "no-store",
    })
      .then((response) => {
        if (response.status === 401) return false;
        return response.ok ? response.json().then((body) => body?.signedIn !== false) : null;
      })
      .catch(() => null);
  }, []);

  return useCallback((event: Press, href: string, via: string, tier: string) => {
    track("checkout", { via, cycle: cycleOf(tier) });
    // A modified click (a new tab, a save) is the visitor's own choice: leave it alone.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // From here the press owns the navigation: it either signs the buyer in on the
    // way to the checkout or goes to the checkout itself — never a second press.
    event.preventDefault();
    const anchor = event.currentTarget;
    anchor.setAttribute("aria-busy", "true");
    let done = false;
    const go = (signedIn: boolean | null) => {
      if (done) return;
      done = true;
      window.location.assign(signedIn === false ? signInToCheckout(href) : href);
    };
    const probe = account.current;
    if (!probe) {
      go(null);
      return;
    }
    const timer = window.setTimeout(() => go(null), PROBE_WAIT_MS);
    const settle = (signedIn: boolean | null) => {
      window.clearTimeout(timer);
      go(signedIn);
    };
    probe.then(settle, () => settle(null));
  }, []);
}

type CheckoutLinkProps = {
  /** The plan's checkout, e.g. "/api/pay/checkout?plan=pro". */
  href: string;
  /** The entry point the press came from, for the funnel: "pricing", "export", "result". */
  via: string;
  /** The plan's tier id; its cycle follows from it. */
  tier: string;
  children: ReactNode;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "children" | "onClick">;

/** A paid control that goes straight from the press to the payment page. */
export function CheckoutLink({ href, via, tier, children, ...rest }: CheckoutLinkProps) {
  const press = useCheckoutPress();
  return (
    <a href={href} data-shipsite-checkout data-product={tier} data-shipsite-cta data-shipsite-moment={via === "pricing" ? "page" : via} data-shipsite-offer={tier} {...rest} onClick={(event) => press(event, href, via, tier)}>
      {children}
    </a>
  );
}
