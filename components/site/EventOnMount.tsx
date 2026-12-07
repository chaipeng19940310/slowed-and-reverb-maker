"use client";

import { useEffect } from "react";

import { track } from "@/lib/analytics";

/**
 * Fires one measurement event once, when the component that marks the moment
 * actually mounts in the visitor's browser (owner-accounts.md "Events") — the
 * server-component way to report a moment like price_view, which fires when
 * the visitor sees the plans with their prices, never on a timer or batch.
 */
export function EventOnMount({ name, props }: { name: string; props?: Record<string, string | number | boolean> }) {
  useEffect(() => {
    track(name, props ?? {});
    // Fires once for the moment this mount marks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
