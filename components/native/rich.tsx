import { Cards } from "@/components/Layout";
import type { ReactNode } from "react";
import type { PageContent } from "../../lib/content";

export type CopySection = PageContent["sections"][number];

/**
 * Links inside approved body copy render as real anchors, and a blank line in
 * the copy is a paragraph break: the copy writes "\n\n" between paragraphs, so
 * those chunks render as separate <p> elements instead of collapsing into one
 * wall of text.
 */
export function Rich({ text, className }: { text: string; className?: string }) {
  const cls = className ?? "section-body";
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, p) => {
        if (paragraph.startsWith("### ")) {
          return (
            <h3 key={p} className="section-subhead">
              {paragraph.slice(4)}
            </h3>
          );
        }
        const parts = paragraph.split(/(\[[^\]]+\]\([^)]+\))/g);
        return (
          <p key={p} className={cls}>
            {parts.map((part, i) => {
              const match = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
              if (match) {
                const href = match[2];
                const external = /^https?:/.test(href);
                return (
                  <a
                    key={i}
                    href={href}
                    className="body-link"
                    {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                  >
                    {match[1]}
                  </a>
                );
              }
              return part;
            })}
          </p>
        );
      })}
    </>
  );
}

/** The page's approved sections, in the array's order, as one reading flow. */
export function ProseSections({ sections }: { sections: readonly CopySection[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.id} id={section.id} className="doc-section">
          <h2 id={section.headingId}>{section.title}</h2>
          {section.body ? <Rich text={section.body} /> : null}
          {section.image ? (
            <figure className="section-figure">
              <img src={section.image.src} alt={section.image.alt} loading="lazy" />
              {section.image.caption ? <figcaption>{section.image.caption}</figcaption> : null}
            </figure>
          ) : null}
          {section.items?.length ? (
            section.items.some((item) => item.points?.length) ? (
              <Cards className="doc-points">
                {section.items.map((item) => (
                  <article key={item.title} id={item.id}>
                    <h3>{item.title}</h3>
                    {item.body ? <Rich text={item.body} /> : null}
                    {item.points?.length ? (
                      <ul className="point-details">
                        {item.points.map((point) => (
                          <li key={point}>
                            <Rich text={point} className="point-detail" />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </article>
                ))}
              </Cards>
            ) : (
              <ul className="doc-points">
                {section.items.map((item) => (
                  <li key={item.title} id={item.id}>
                    <h3>{item.title}</h3>
                    {item.body ? <Rich text={item.body} /> : null}
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {section.steps?.length ? (
            <ol className="doc-points">
              {section.steps.map((step) => (
                <li key={step.title}>
                  <h3>{step.title}</h3>
                  <Rich text={step.body} />
                  {step.points?.length ? (
                    <ul className="point-details">
                      {step.points.map((point) => (
                        <li key={point}>
                          <Rich text={point} className="point-detail" />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ))}
    </>
  );
}

/** One closing band that returns the visitor to the tool with its own verb. */
export function BackToTool({ label, line }: { label: ReactNode; line?: ReactNode }) {
  return (
    <section className="closing-band">
      <div className="closing-inner">
        {line ? <p className="closing-line">{line}</p> : null}
        <a href="/" className="btn btn-primary closing-action">
          {label}
        </a>
      </div>
    </section>
  );
}
