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
  bestEffort(() => {
    window.__shipsiteEvents = window.__shipsiteEvents ?? [];
    window.__shipsiteEvents.push({ name, path, at });
  });

  // A failed analytics integration must not stop the tool or other sinks.
  if (process.env.NEXT_PUBLIC_BUILD_ENV === "production") {
    const tags = (siteConfig as { analyticsTags?: Record<string, string> }).analyticsTags ?? {};
    if (tags.gtm) bestEffort(() => {
      const dataLayer = (window as { dataLayer?: Record<string, unknown>[] }).dataLayer;
      if (Array.isArray(dataLayer)) dataLayer.push({ event: "shipsite_event", shipsite_name: name, ...props });
    });
    if (tags.plausible) bestEffort(() => {
      const plausible = (window as { plausible?: (event: string, options?: { props?: EventProps }) => void }).plausible;
      plausible?.(name, { props });
    });
    if (tags.clarity) bestEffort(() => {
      const clarity = (window as { clarity?: (action: string, event: string) => void }).clarity;
      clarity?.("event", name);
    });
  }

  bestEffort(() => {
    // Aggregate mode keeps no session id. Prefer a beacon so an export click
    // can still be reported before navigation; fall back if it isn't queued.
    const body = JSON.stringify({ name, path, props });
    try {
      if (navigator.sendBeacon?.("/api/_site/events", new Blob([body], { type: "application/json" }))) return;
    } catch {
      /* fall through to fetch */
    }
    // The shared measurement watcher wraps fetch; a wrapper can throw before
    // returning a promise, so handle synchronous failures as well as rejections.
    void fetch("/api/_site/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  });
}

function bestEffort(report: () => void): void {
  try {
    report();
  } catch {
    /* Measurement is optional; audio loading, rendering, and export are not. */
  }
}
