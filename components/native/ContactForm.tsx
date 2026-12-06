"use client";

import { useState } from "react";

/** The site's contact form: posts to the Worker, which stores the message in D1. */
export function ContactForm({ submitLabel }: { submitLabel: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus("Sending…");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        setStatus("Message received. The site owner reads every message and replies by email.");
        form.reset();
      } else {
        setStatus(
          body.error === "rate_limited"
            ? "Too many messages from this address just now. Please try again later."
            : "The message could not be stored. Please try again in a moment."
        );
      }
    } catch {
      setStatus("The message could not be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-shipsite-contact className="contact-form" onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="contact-email">Your email</label>
        <input
          id="contact-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
        />
      </div>
      <div className="field">
        <label htmlFor="contact-message">Message</label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={7}
          placeholder="What you expected, what happened instead, and anything else that helps."
        />
      </div>
      <button type="submit" className="btn btn-primary contact-submit" disabled={busy} aria-busy={busy}>
        {submitLabel}
      </button>
      <p data-shipsite-status role="status" aria-live="polite" className="contact-status">
        {status}
      </p>
    </form>
  );
}
