"use client";

/**
 * The site's one measurement helper (owner-accounts.md "Events"): every event
 * goes through track() at the moment it happens — never batched on page load.
 * It keeps the event in window.__shipsiteEvents for QA to read, forwards it to
 * any analytics platform the page actually loads (production builds only,
 * ids read from the site config's analyticsTags), and records it first-party
 * through POST /api/_site/events. This site runs in "aggregate" mode, so no
 * session id is kept and no file name, waveform or parameter is ever attached.
 */

import { siteConfig } from "./site-config";

type EventProps = Record<string, string | number | boolean>;

declare global {
  interface Window {
    __shipsiteEvents?: { name: string; path: string; at: number }[];
  }
}

export function track(name: string, props: EventProps = {}) {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;
  const at = Date.now();
  window.__shipsiteEvents = window.__shipsiteEvents ?? [];
  window.__shipsiteEvents.push({ name, path, at });

  // Platforms the page loads, read from the site config's analyticsTags.
  // None is connected on this site today; the owner's tags go live here.
  if (process.env.NEXT_PUBLIC_BUILD_ENV === "production") {
    const tags = (siteConfig as { analyticsTags?: Record<string, string> }).analyticsTags ?? {};
    const dataLayer = (window as { dataLayer?: Record<string, unknown>[] }).dataLayer;
    if (tags.gtm && Array.isArray(dataLayer)) {
      dataLayer.push({ event: "shipsite_event", shipsite_name: name, ...props });
    }
    const plausible = (window as { plausible?: (event: string, options?: { props?: EventProps }) => void }).plausible;
    if (tags.plausible && plausible) plausible(name, { props });
    const clarity = (window as { clarity?: (action: string, event: string) => void }).clarity;
    if (tags.clarity && clarity) clarity("event", name);
  }

  // First-party record. sendBeacon first, so a click that navigates (the
  // download anchor) still reports before the page unloads.
  // Aggregate mode keeps no session id, so the body carries none.
  const body = JSON.stringify({ name, path, props });
  try {
    if (typeof navigator.sendBeacon === "function") {
      // Only a beacon the browser actually queued counts. A refused one (queue
      // full, payload type not accepted) used to be dropped silently; it now
      // falls through to the keepalive fetch below.
      if (navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }))) return;
    }
  } catch {
    /* fall through to fetch */
  }
  void fetch("/api/_site/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {
    /* measurement must never break the tool */
  });
}
