"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { track } from "@/lib/analytics";

/**
 * One first-party page_view per navigation, fired when the visitor actually
 * lands on (or moves within) the site — never for anything else, and the
 * entrance flag only when they arrived from another site or a fresh visit
 * (owner-accounts.md "Events").
 */
export function PageTracker() {
  const pathname = usePathname();
  useEffect(() => {
    let entrance = false;
    try {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const referrer = document.referrer ? new URL(document.referrer).host : "";
      entrance = referrer !== window.location.host && (!nav || nav.type !== "reload");
    } catch {
      entrance = false;
    }
    track("page_view", entrance ? { entrance: true } : {});
  }, [pathname]);
  return null;
}
