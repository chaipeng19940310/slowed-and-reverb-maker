"use client";

import { useEffect } from "react";
import type { SiteConfig } from "../lib/site-config";
import { installShipsiteFunnel, track, trackPageView } from "../lib/analytics";

/**
 * The site's own first-party measurement (owner-accounts.md, "Analytics").
 * Mounted once inside every page's <body> by PageRenderer: it posts a
 * page_view event to the site's own /api/_site/events endpoint (the Worker
 * tags the environment) and installs the selling-funnel delegate, which
 * reports paywall_shown / cta_click from data-shipsite-paywall /
 * data-shipsite-cta elements wherever the page grows one. Everything is an
 * anonymous aggregate count: no cookie, no storage, no identifier, exactly
 * what the privacy page describes.
 *
 * It also loads the owner's analytics platforms from config.analyticsTags —
 * on the production site only and never on a preview — reading the ids as
 * data and hard-coding none of them. No <script> element is stamped in the
 * markup: each tag is appended from this effect with
 * document.createElement("script"), each vendor's bootstrap (window.dataLayer
 * and gtag, the window.clarity queue) written as ordinary code here.
 */
export function Analytics({ tags }: { tags?: SiteConfig["analyticsTags"] }) {
  useEffect(() => {
    trackPageView();
    installShipsiteFunnel(track);
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || !tags) return;
    const append = (src: string, attrs: Record<string, string> = {}) => {
      const s = document.createElement("script");
      s.async = true;
      s.src = src;
      for (const [key, value] of Object.entries(attrs)) {
        s.setAttribute(key, value);
      }
      document.head.appendChild(s);
    };
    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      append(
        "https://www.googletagmanager.com/gtag/js?id=" +
          encodeURIComponent(tags.ga4),
      );
    }
    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      append(
        "https://www.googletagmanager.com/gtm.js?id=" +
          encodeURIComponent(tags.gtm),
      );
    }
    if (tags.clarity) {
      if (!window.clarity) {
        const queue = function clarityQueue(...args: unknown[]) {
          (queue.q = queue.q || []).push(args);
        } as ((...args: unknown[]) => void) & { q?: unknown[] };
        window.clarity = queue;
      }
      append(
        "https://www.clarity.ms/tag/" + encodeURIComponent(tags.clarity),
      );
    }
    if (tags.plausible?.src) {
      append(tags.plausible.src, { "data-domain": tags.plausible.domain });
    }
    if (tags.cloudflare) {
      append("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }
  }, [tags]);
  return null;
}
