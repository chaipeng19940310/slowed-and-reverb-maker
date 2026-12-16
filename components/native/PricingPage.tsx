import "../../app/frame.css";
import type { ReactNode } from "react";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { AccountArea } from "../AccountArea";
import CheckoutRecovery from "../CheckoutRecovery";
import { Rich } from "./rich";
import { EventOnMount } from "../site/EventOnMount";
import { CheckoutLink } from "../CheckoutLink";

const FREE_FEATURES = [
  "Full maker: speed, reverb and presets",
  "One slowed + reverb WAV export at a time",
  "Runs in your browser, files stay on your device",
];

// Pro's contract numbers (1 free file, 10-file batch, 100 exports, 30 presets)
// live here only, so the page states each fact once. The felt benefit leads
// (what changes for the visitor); the raw counts follow as small print.
const PRO_ENTITLEMENTS = [
  "Save up to 30 custom presets",
  "Up to 10 files per batch export",
  "100 batch exports a month",
];

const YEARLY_FEATURES = ["Everything in monthly Pro"];

function PlanCard({
  name,
  price,
  per,
  benefit,
  note,
  features,
  badge,
  highlighted,
  specs,
  children,
}: {
  name: string;
  price: string;
  per: string;
  benefit: string;
  note?: string;
  features: string[];
  badge?: string;
  highlighted?: boolean;
  specs?: boolean;
  children?: ReactNode;
}) {
  return (
    <article className={highlighted ? "plan-card plan-card-lead" : "plan-card"}>
      {badge ? <p className="plan-badge">{badge}</p> : null}
      <h3>{name}</h3>
      <p className="plan-price">
        <strong>{price}</strong> <span className="plan-per">{per}</span>
      </p>
      <p className="plan-benefit">{benefit}</p>
      <ul className={specs ? "plan-list plan-specs" : "plan-list"}>
        {features.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {note ? <p className="plan-note">{note}</p> : null}
      {children}
      {/* The site's contract (/pricing/ plan terms and /terms/): the refund and cancel promise beside every paid card's button. */}
    </article>
  );
}

export default function PricingPage({
  content,
  config,
}: {
  content: PageContent;
  config: SiteConfig;
}) {
  const plans = content.sections.find((s) => s.id === "plans");
  const comparison = content.sections.find((s) => s.id === "comparison");
  const faqSection = content.sections.find((s) => s.id === "faq");
  const trust = content.sections.find((s) => s.id === "trust");
  const table = comparison?.table;
  // strategy commits show_last_updated: the date the copy was last revised is
  // shown to the visitor, matching the page's dateModified.
  const updatedLabel = content.updated
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${content.updated}T00:00:00Z`))
    : null;
  // The pricing moment (owner-accounts.md "Events"): the visitor sees the
  // plans with their prices, so price_view fires when this page mounts.
  return (
    <div className="page">
      <EventOnMount name="price_view" props={{ where: "pricing" }} />
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader config={config} />
      <main id="main" className="page-shell">
        <CheckoutRecovery />
        <header className="doc-hero">
          <h1>{content.h1}</h1>
          <Rich text={content.heroText} className="lede section-body" />
          {updatedLabel ? (
            <p className="doc-updated">
              Last updated{" "}
              <time dateTime={content.updated}>{updatedLabel}</time>
            </p>
          ) : null}
        </header>

        <section id="plans" className="section" aria-labelledby="plans-title">
          <h2 id="plans-title">{plans?.title ?? "Pro plans"}</h2>
          {plans?.body ? <Rich text={plans.body} /> : null}
          <div className="ss-set">
            <div className="plan-grid ss-cards" data-columns="2">
              <PlanCard
                name="Free"
                price="$0"
                per="today"
                benefit="Hear the full mix, reverb tail included, and export a WAV now."
                note="No account, nothing to install."
                features={FREE_FEATURES}
              >
                <a className="btn plan-btn" href="/#tool">
                  Open the free maker
                </a>
              </PlanCard>
              <PlanCard
                name="Pro monthly"
                price="$4.99"
                per="/ month"
                benefit="The most popular choice — finish a set of clips without dialing in the same sound again."
                note="For regular batch edits."
                features={PRO_ENTITLEMENTS}
                highlighted
                specs
              >
                <CheckoutLink
                  className="btn btn-primary plan-btn"
                  href="/api/pay/checkout?plan=pro"
                  via="pricing"
                  tier="pro"
                  data-shipsite-checkout="pro"
                  data-product="pro"
                >
                  Get Pro for $4.99 a month
                </CheckoutLink>
              </PlanCard>
              <PlanCard
                name="Pro yearly"
                price="$4.16"
                per="/ month"
                benefit="The same Pro on one payment that covers 12 months."
                note="Save 17% compared with monthly. Billed as $49.90 today, renews at $49.90 a year."
                features={YEARLY_FEATURES}
                specs
              >
                <CheckoutLink
                  className="btn plan-btn"
                  href="/api/pay/checkout?plan=pro-year"
                  via="pricing"
                  tier="pro-year"
                  data-shipsite-checkout="pro-year"
                  data-product="pro-year"
                >
                  Get Pro yearly for $49.90 ($4.16 a month)
                </CheckoutLink>
              </PlanCard>
            </div>
          </div>
          <p id="plan-terms" className="plan-terms">
            7-day money-back guarantee: if you have not used Pro, request a full refund
            within 7 days of purchase. Cancel any time via the{" "}
            <a href="/api/pay/portal" data-shipsite-billing-portal="true">billing portal</a>;
            cancellation runs to the end of the current billing period. Both Pro plans renew until you cancel.
          </p>
        </section>

        {table ? (
          <section id="comparison" className="section" aria-labelledby="comparison-title">
            <h2 id="comparison-title">{comparison?.title ?? "Compare billing periods"}</h2>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {table.columns.map((col) => (
                      <th key={col} scope="col">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => (
                    <tr key={row.recordKey}>
                      {row.cells.map((cell, i) => (
                        <td key={i}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <section id="faq" className="section" aria-labelledby="faq-title">
          <h2 id="faq-title">{faqSection?.title ?? "Billing questions"}</h2>
          {faqSection?.body ? <Rich text={faqSection.body} /> : null}
          <div className="faq-list">
            {(content.faq ?? []).map((item) => (
              <details key={item.question} className="faq-item">
                <summary>{item.question}</summary>
                <Rich text={item.answer} />
              </details>
            ))}
          </div>
        </section>

        {trust ? (
          <section id="trust" className="section" aria-labelledby="trust-title">
            <h2 id="trust-title">{trust.title}</h2>
            <Rich text={trust.body ?? ""} />
          </section>
        ) : null}

        <section className="section closing-back">
          <p>
            Not ready to pay?{" "}
            <a className="body-link" href="/#tool">
              Open the free maker
            </a>{" "}
            and export a slowed + reverb WAV right now. New to the effect? The{" "}
            <a className="body-link" href="/make-a-song-slowed-and-reverb/">
              slowed and reverb guide
            </a>{" "}
            walks the four steps first.
          </p>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
