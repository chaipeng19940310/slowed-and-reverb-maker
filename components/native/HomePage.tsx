"use client";

import { useState, type ReactNode } from "react";
import type { SiteConfig } from "../../lib/site-config";
import type { PageContent } from "../../lib/content";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { SingleMixTool, BatchMixTool } from "./MixTool";
import { Rich } from "./rich";
import { HeroTool } from "../Layout";
import AuthReturnHandler from "../AuthReturnHandler";
import CheckoutRecovery from "../CheckoutRecovery";

/** Render one approved copy section, in the array's order. */
function Section({ section, credit }: { section: PageContent["sections"][number]; credit?: ReactNode }) {
  return (
    <section id={section.id} className="section">
      <div className="section-inner">
        <h2>{section.title}</h2>
        {section.body ? <Rich text={section.body} /> : null}
        {section.image ? (
          <figure className="section-figure">
            <img src={section.image.src} alt={section.image.alt} loading="lazy" />
            {section.image.caption ? <figcaption>{section.image.caption}</figcaption> : null}
          </figure>
        ) : null}
        {section.steps?.length ? (
          <div className="ss-set">
            <ol className="step-list ss-cards" data-columns="2">
              {section.steps.map((step) => (
                <li key={step.title}>
                  <h3>{step.title}</h3>
                  <Rich text={step.body} />
                  {step.image ? (
                    <img src={step.image.src} alt={step.image.alt} loading="lazy" className="step-figure" />
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {section.items?.length ? (
          <ol className="step-list">
            {section.items.map((item) => (
              <li key={item.title}>
                <h3>{item.title}</h3>
                <Rich text={item.body} />
              </li>
            ))}
          </ol>
        ) : null}
        {section.table ? (
          <figure className="section-table">
            <figcaption>{section.table.caption}</figcaption>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {section.table.columns.map((col) => (
                      <th key={col} scope="col">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.cells.map((cell, i) => (
                        <td key={i}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </figure>
        ) : null}
        {section.table && section.id === "worked-example" ? (
          <Rich text="Now that you’ve set the speed, [check whether reverb blurs the lyrics](/make-a-song-slowed-and-reverb/)." />
        ) : null}
      </div>
      {credit}
    </section>
  );
}

export default function HomePage({
  content,
  config,
}: {
  content: PageContent;
  config: SiteConfig;
}) {
  const t = uiStringsFor(config.language);
  const [fileLoaded, setFileLoaded] = useState(false);
  const faqSection = content.sections.find((s) => s.id === "faq");
  const faq = content.faq ?? [];
  return (
    <div className="page">
      <a href="#tool" className="skip-link">
        {t.skipToContent}
      </a>
      <SiteHeader config={config} />
      <main id="main"><article>
        <AuthReturnHandler />
        <CheckoutRecovery />
        <HeroTool
          id="tool"
          title={content.h1}
          intro={<Rich text={content.heroText} className="lede" />}
        >
          <SingleMixTool t={t} onFileLoaded={() => setFileLoaded(true)} />
          {!content.sections.some(section => section.id === "duration") ? (
            <div className="batch-wrap" data-batch-section>
              <h2 className="batch-heading">{t.batchChoose}</h2>
              <BatchMixTool t={t} />
            </div>
          ) : null}
        </HeroTool>
        {[...content.sections].flatMap(section => section.id === "return" && !faqSection && faq.length ? [{id:"faq",title:t.questionsTitle,body:""}, section] : [section]).map((section) =>
          section.id === "faq" ? (
            <section key={section.id} id="faq" className="section">
              <div className="section-inner">
                <h2>{faqSection?.title ?? section.title}</h2>
                {section.body ? <Rich text={section.body} /> : null}
                <div className="faq-list">
                  {faq.map((item) => (
                    <details key={item.question} className="faq-item">
                      <summary>{item.question}</summary>
                      <Rich text={item.answer} />
                    </details>
                  ))}
                </div>
              </div>
            </section>
          ) : section.id === "example" || section.id === "duration" ? (
            <Section
              key={section.id}
              section={section}
              credit={
                <div data-shipsite-example-credit id="examples-credit" className="example-credit">
                  Example track: &ldquo;Come Up For Air&rdquo; by SackJo22,{" "}
                  <a href="https://ccmixter.org/files/SackJo22/30285" target="_blank" rel="noreferrer">
                    ccMixter
                  </a>
                  , CC BY 3.0.
                </div>
              }
            />
          ) : (
            <Section key={section.id} section={section.id === "tool" ? {...section, id: "instructions"} : section} />
          ),
        )}
        {content.updated ? (
          <div className="page-shell">
            <p className="page-updated">
              Last updated <time dateTime={content.updated}>{content.updated}</time>
            </p>
          </div>
        ) : null}
        {!content.sections.some(section => section.id === "return") && <p className="return-to-mix"><a href="#tool">{t.chooseFile}</a></p>}
      </article></main>
      <SiteFooter config={config} />
    </div>
  );
}
