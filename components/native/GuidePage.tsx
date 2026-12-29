import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ProseSections, BackToTool, Rich } from "./rich";

// The how-to guide page: the approved copy renders as-is in the same
// doc family as /terms/ and /pricing/ (doc-hero, doc-body, FAQ details,
// one closing band back to the tool).
export default function GuidePage({
  content,
  config,
}: {
  content: PageContent;
  config: SiteConfig;
}) {
  const openMaker = content.ctas.find((cta) => cta.primary) ?? content.ctas[0];
  return (
    <div className="page">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader config={config} />
      <main id="main" className="page-shell"><article>
        <header className="doc-hero">
          <h1>{content.h1}</h1>
          <Rich text={content.heroText} className="lede" />
          {content.updated ? <p className="format-hint">Last updated <time dateTime={content.updated}>{content.updated}</time></p> : null}
          <p className="hero-ctas">
            {content.ctas.map((cta) => (
              <a
                key={cta.label}
                className={cta.primary ? "btn btn-primary" : "btn"}
                href={cta.href}
              >
                {cta.label}
              </a>
            ))}
          </p>
        </header>
        <div className="doc-body">
          <ProseSections sections={content.sections} />
          {(content.faq ?? []).length ? (
            <section id="faq" aria-labelledby="faq-title">
              <h2 id="faq-title">Frequently asked questions</h2>
              <div className="faq-list">
                {(content.faq ?? []).map((item) => (
                  <details key={item.question} className="faq-item">
                    <summary>{item.question}</summary>
                    <Rich text={item.answer} />
                  </details>
                ))}
              </div>
            </section>
          ) : null}
        </div>
        <BackToTool
          label={openMaker?.label ?? "Open the maker"}
          line="Got the steps? Take your song to the maker and hear the reverb tail before you export."
        />
      </article></main>
      <SiteFooter config={config} />
    </div>
  );
}
