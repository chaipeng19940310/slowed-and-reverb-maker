import type { ReactNode } from "react";
import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { AccountArea } from "../AccountArea";
import { Rich } from "./rich";
import { EventOnMount } from "../site/EventOnMount";

const FREE_FEATURES = [
  "Full maker: speed, reverb and presets",
  "One slowed + reverb WAV export at a time",
  "Runs in your browser — files stay on your device",
];

// Pro's contract numbers (1 free file, 10-file batch, 100 exports, 30 presets)
// live here only, so the page states each fact once.
const PRO_ENTITLEMENTS = [
  "10 files in one batch",
  "100 batch exports a month",
  "30 saved custom presets",
];

const YEARLY_FEATURES = [
  "Everything in monthly Pro",
  "One payment covers 12 months",
];

function PlanCard({
  name,
  price,
  per,
  note,
  features,
  highlighted,
  children,
}: {
  name: string;
  price: string;
  per: string;
  note: string;
  features: string[];
  highlighted?: boolean;
  children?: ReactNode;
}) {
  return (
    <article className={highlighted ? "plan-card plan-card-lead" : "plan-card"}>
      <h3>{name}</h3>
      <p className="plan-price">
        <strong>{price}</strong> <span className="plan-per">{per}</span>
      </p>
      <p className="plan-note">{note}</p>
      <ul className="plan-list">
        {features.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {children}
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
        <header className="doc-hero">
          <h1>{content.h1}</h1>
          <Rich text={content.heroText} className="lede section-body" />
        </header>

        <section id="plans" className="section" aria-labelledby="plans-title">
          <h2 id="plans-title">{plans?.title ?? "Pro plans"}</h2>
          {plans?.body ? <Rich text={plans.body} /> : null}
          <div className="plan-grid">
            <PlanCard
              name="Free"
              price="$0"
              per="today"
              note="No account, nothing to install."
              features={FREE_FEATURES}
            >
              <a className="btn btn-primary plan-btn" href="/#tool">
                Open the free maker
              </a>
            </PlanCard>
            <PlanCard
              name="Pro monthly"
              price="$4.99"
              per="/ month"
              note="For regular batch edits."
              features={PRO_ENTITLEMENTS}
              highlighted
            >
              <a
                className="btn btn-primary plan-btn"
                href="/api/pay/checkout?plan=pro"
                data-shipsite-checkout="pro"
                data-product="pro"
              >
                Subscribe to Pro monthly
              </a>
            </PlanCard>
            <PlanCard
              name="Pro yearly"
              price="$49.90"
              per="/ year"
              note="About $4.16 a month — save 17%."
              features={YEARLY_FEATURES}
            >
              <a
                className="btn plan-btn"
                href="/api/pay/checkout?plan=pro-year"
                data-shipsite-checkout="pro-year"
                data-product="pro-year"
              >
                Subscribe to Pro yearly
              </a>
            </PlanCard>
          </div>
          <p className="plan-terms">
            Both Pro plans renew until you cancel. Manage or cancel any time in
            the <a href="/api/pay/portal" data-shipsite-billing-portal="true">billing portal</a>.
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
            and export a slowed + reverb WAV right now.
          </p>
        </section>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
