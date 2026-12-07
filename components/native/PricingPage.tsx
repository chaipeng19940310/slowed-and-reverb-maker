import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich } from "./rich";
import { EventOnMount } from "../site/EventOnMount";

const PRO_ENTITLEMENTS = [
  "10 files in one batch",
  "100 batch exports a month",
  "30 saved custom presets",
];

function PlanCard({
  name,
  price,
  per,
  note,
  cta,
  planId,
  highlighted,
}: {
  name: string;
  price: string;
  per: string;
  note: string;
  cta: string;
  planId: string;
  highlighted?: boolean;
}) {
  return (
    <article className={highlighted ? "plan-card plan-card-lead" : "plan-card"}>
      <h3>{name}</h3>
      <p className="plan-price">
        <strong>{price}</strong> <span className="plan-per">{per}</span>
      </p>
      <p className="plan-note">{note}</p>
      <ul className="plan-list">
        {PRO_ENTITLEMENTS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <a
        className="btn btn-primary plan-cta-btn"
        data-shipsite-checkout="true"
        data-product={planId}
        href={`/api/pay/checkout?plan=${planId}`}
      >
        {cta}
      </a>
      <p className="plan-terms">Renews until you cancel once billing opens. Cancel from the billing contact form.</p>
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
              name={plans?.items?.[0]?.title ?? "Pro"}
              price="$4.99"
              per="/ month"
              note="Try Pro one month at a time."
              cta="Start Pro monthly"
              planId="pro"
              highlighted
            />
            <PlanCard
              name={plans?.items?.[1]?.title ?? "Pro"}
              price="$49.90"
              per="/ year"
              note="Billed yearly. Save 17% — two months free."
              cta="Start Pro yearly"
              planId="pro_yearly"
            />
          </div>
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
            {table.lastCheckedAt ? (
              <p className="table-note">
                Checked <time dateTime={table.lastCheckedAt.slice(0, 10)}>{table.lastCheckedAt.slice(0, 10)}</time>
              </p>
            ) : null}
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
