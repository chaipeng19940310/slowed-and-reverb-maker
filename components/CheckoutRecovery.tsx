"use client";

/*
 * Conversion check step 8 — Recovery (owner request orq_r18feipf1l).
 *
 * Six paid controls were pressed and no payment followed, and nothing recorded the
 * abandoned checkouts: there was no recovery record and the buyer who came back was
 * never shown the plan they had left.
 *
 * This banner is that record's face. It asks the Worker for this visitor's own
 * unfinished checkout (by account, or by the first-party recovery cookie the checkout
 * set), and shows exactly the plan they left — the tier, the price, and the real time
 * left on the checkout link. The countdown is the Stripe session's own expires_at,
 * ticking down; it reaches zero and stays there, it is never restarted to renew urgency.
 * At zero the link is dead, so the button honestly offers a new checkout of the same
 * plan at the same price. "No thanks" records the dismissal and stays dismissed.
 */

import { useEffect, useState } from "react";

type Recovery = {
  id: string;
  tier: string;
  /** The plan's name and the contract's price, e.g. "Pro" / "$4.99 a month". */
  plan_label: string;
  price_label: string;
  /** Epoch seconds: the checkout session's own expiry. */
  expires_at: number;
  /** The Stripe recovery link for the same plan, when it is still usable. */
  resume_url: string | null;
};

/** Seconds left, the way a countdown reads: 1 h 58 min 03 s. */
function formatLeft(seconds: number) {
  const pad = (value: number) => String(value).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h} h ${pad(m)} min ${pad(s)} s` : `${m} min ${pad(s)} s`;
}

export default function CheckoutRecovery() {
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    let alive = true;
    fetch("/api/pay/recovery", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
      cache: "no-store",
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { recovery?: Recovery | null } | null) => {
        if (alive && body?.recovery) setRecovery(body.recovery);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const left = recovery ? Math.max(0, recovery.expires_at - nowSec) : 0;
  const running = recovery !== null && left > 0;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  if (!recovery || dismissed) return null;

  const expired = left <= 0;
  const href = expired ? `/api/pay/checkout?plan=${encodeURIComponent(recovery.tier)}&via=recovery` : "/api/pay/recovery/resume";

  const dismiss = () => {
    setDismissed(true);
    void fetch("/api/pay/recovery/dismiss", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ id: recovery.id }),
      keepalive: true,
    }).catch(() => {});
  };

  return (
    <aside className="recovery-banner" aria-label="Your unfinished checkout" data-shipsite-recovery>
      <div className="recovery-text">
        <p className="recovery-eyebrow">Welcome back</p>
        <p className="recovery-title">
          You were looking at {recovery.plan_label} — {recovery.price_label}
        </p>
        <p className="recovery-timer" data-shipsite-recovery-countdown>
          {expired
            ? "That checkout link has expired."
            : `Your checkout link expires in ${formatLeft(left)}.`}
        </p>
      </div>
      <div className="recovery-actions">
        <a className="recovery-cta" href={href} data-shipsite-recovery-resume>
          {expired
            ? `Start again with ${recovery.plan_label} — ${recovery.price_label}`
            : `Finish this checkout — ${recovery.price_label}`}
        </a>
        <button type="button" className="recovery-dismiss" onClick={dismiss}>
          No thanks
        </button>
      </div>
    </aside>
  );
}
