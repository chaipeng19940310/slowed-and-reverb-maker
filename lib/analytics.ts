"use client";

/**
 * First-party event tracking, the site's one measurement helper.
 *
 * Every event is an anonymous count (runtimePrivacy.analytics is "aggregate"):
 * nothing is kept in the browser, no cookie, no sessionStorage, no localStorage,
 * no visit id. Events are pushed to window.__shipsiteEvents (in memory, for
 * tests), forwarded to any analytics platform the page loaded (production only)
 * and POSTed to the site's own Worker at /api/_site/events, which stores them
 * in D1 (shipsite_events, sid always empty). See .shipsite/plan/owner-accounts.md,
 * "Analytics".
 */

type EventProps = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    __shipsiteEvents?: { name: string; path: string; at: string }[];
    __shipsiteFunnel?: FunnelState;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (name: string, options?: { props?: EventProps }) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

export interface FunnelState {
  version: string;
  ref: string;
  events: { name: string; props: EventProps; at: string }[];
}

const NAME_RE = /^[a-z][a-z0-9_.]{0,39}$/;
const EVENTS_URL = "/api/_site/events";

function isProduction(): boolean {
  return process.env.NEXT_PUBLIC_BUILD_ENV === "production";
}

function newEventId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return (
    "evt_" +
    Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

function send(body: string): void {
  try {
    if (
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(EVENTS_URL, new Blob([body], { type: "application/json" }))
    ) {
      return;
    }
  } catch {
    /* fall through to fetch */
  }
  void fetch(EVENTS_URL, { method: "POST", body, keepalive: true })
    .then((r) => r.body?.cancel())
    .catch(() => {
      /* counting must never break the page */
    });
}

/** The site's one event helper: memory, loaded vendors (production), Worker. */
export function track(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined" || !NAME_RE.test(name)) return;
  const path = window.location.pathname;
  const at = new Date().toISOString();
  window.__shipsiteEvents = window.__shipsiteEvents ?? [];
  window.__shipsiteEvents.push({ name, path, at });
  if (isProduction()) {
    try {
      if (typeof window.gtag === "function") window.gtag("event", name, props);
    } catch {
      /* vendor not loaded */
    }
    try {
      if (typeof window.plausible === "function") window.plausible(name, { props });
    } catch {
      /* vendor not loaded */
    }
    try {
      if (typeof window.clarity === "function") {
        window.clarity("event", name);
        window.clarity("set", "funnel_step", name);
      }
    } catch {
      /* vendor not loaded */
    }
  }
  send(JSON.stringify({ id: newEventId(), name, path, props, sid: "" }));
}

/** page_view once per page view, entrance when it opens a visit. */
export function trackPageView(): void {
  if (typeof window === "undefined") return;
  const nav = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  const reloaded = nav?.type === "reload";
  let otherHost = false;
  try {
    otherHost = document.referrer
      ? new URL(document.referrer).host !== window.location.host
      : true;
  } catch {
    otherHost = true;
  }
  track("page_view", otherHost && !reloaded ? { entrance: true } : {});
}

/**
 * The selling funnel, from the platform's contract (owner-accounts.md):
 * reports paywall_shown / cta_click from data-shipsite-paywall /
 * data-shipsite-cta elements and decorates same-origin CTA links with
 * sfr/offer/variant/moment.
 */
export function installShipsiteFunnel(
  trackFn: (name: string, props?: EventProps) => void,
): FunnelState {
  if (typeof window === "undefined") {
    return { version: "selling-funnel.v1", ref: "", events: [] };
  }
  if (window.__shipsiteFunnel) return window.__shipsiteFunnel;
  var MOMENTS = ["wait", "limit", "result", "export", "return", "page"];
  var TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
  var VARIANT =
    /^(?:[a-z0-9][a-z0-9_.-]{0,39}|[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7}(?:,[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7})*)$/;
  var ref = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
  var state: FunnelState = { version: "selling-funnel.v1", ref: ref, events: [] };
  window.__shipsiteFunnel = state;
  function own(el: Element): EventProps {
    var out: EventProps = {};
    var moment = el.getAttribute("data-shipsite-moment");
    if (moment && MOMENTS.indexOf(moment) >= 0) out.moment = moment;
    var offer = el.getAttribute("data-shipsite-offer");
    if (offer && TAG.test(offer)) out.offer_id = offer;
    var variant = el.getAttribute("data-shipsite-variant");
    if (variant && variant.length <= 80 && VARIANT.test(variant)) out.variant = variant;
    return out;
  }
  function tagsOf(el: Element): EventProps {
    var out = own(el);
    var wall = el.closest("[data-shipsite-paywall]");
    if (wall && wall !== el) {
      var w = own(wall);
      for (var key in w) if (!(key in out)) out[key] = w[key];
    }
    return out;
  }
  function report(name: string, props: EventProps): void {
    var body = Object.assign({}, props, { ref: ref });
    state.events.push({ name: name, props: body, at: new Date().toISOString() });
    try {
      trackFn(name, body);
    } catch (e) {
      /* counting must never break the page */
    }
  }
  function decorate(a: Element | null): void {
    if (!a || !a.getAttribute || !a.getAttribute("href")) return;
    try {
      var url = new URL(a.getAttribute("href") as string, location.href);
      if (url.origin !== location.origin) return;
      var t = tagsOf(a);
      url.searchParams.set("sfr", ref);
      if (t.offer_id) url.searchParams.set("offer", String(t.offer_id));
      if (t.variant) url.searchParams.set("variant", String(t.variant));
      if (t.moment) url.searchParams.set("moment", String(t.moment));
      var next = url.pathname + url.search + url.hash;
      if (a.getAttribute("href") !== next) a.setAttribute("href", next);
    } catch (e) {
      /* a malformed href is not ours to fix here */
    }
  }
  function shown(el: Element): boolean {
    if (el.closest("[hidden]") || el.closest('[aria-hidden="true"]')) return false;
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    var s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity || 1) > 0;
  }
  var showing = new WeakSet<Element>();
  function scan(): void {
    document.querySelectorAll("[data-shipsite-paywall]").forEach(function (el) {
      var now = shown(el);
      if (now && !showing.has(el)) {
        showing.add(el);
        report("paywall_shown", tagsOf(el));
      } else if (!now && showing.has(el)) {
        showing.delete(el);
      }
    });
    document.querySelectorAll("a[data-shipsite-cta]").forEach(decorate);
  }
  document.addEventListener(
    "click",
    function (event) {
      var target = event.target as Element | null;
      var el = target && target.closest ? target.closest("[data-shipsite-cta]") : null;
      if (!el) return;
      var a = el.closest("a[href]");
      if (a) decorate(a);
      report("cta_click", tagsOf(el));
    },
    true,
  );
  var pending = false;
  function later(): void {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      scan();
    });
  }
  new MutationObserver(later).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["hidden", "class", "style", "open", "data-state", "aria-hidden"],
  });
  // A card that fades or grows in becomes visible after its last mutation: read it again when the motion ends.
  document.addEventListener("transitionend", later, true);
  document.addEventListener("animationend", later, true);
  window.addEventListener("load", later);
  scan();
  return state;
}
