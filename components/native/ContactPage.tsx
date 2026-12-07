import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { Rich } from "./rich";
import { ContactForm } from "./ContactForm";

export default function ContactPage({
  content,
  config,
}: {
  content: PageContent;
  config: SiteConfig;
}) {
  const include = content.sections.find((s) => s.id === "what-to-include");
  const rest = content.sections.filter((s) => s.id !== "what-to-include");
  return (
    <div className="page">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader config={config} />
      <main id="main" className="page-shell">
        <header className="doc-hero">
          <h1>{content.h1}</h1>
          <Rich text={content.heroText} className="lede" />
        </header>
        <div className="contact-grid">
          <div className="contact-form-col">
            <h2>Send a message</h2>
            <ContactForm submitLabel="Send message" />
            <p className="contact-email-line">
              Prefer email? Write to{" "}
              <a href={`mailto:${config.contactEmail ?? "hello@slowed-and-reverb-maker.com"}`}>
                {config.contactEmail ?? "hello@slowed-and-reverb-maker.com"}
              </a>
              .
            </p>
          </div>
          <aside className="contact-aside">
            {include ? (
              <section id={include.id}>
                <h2>{include.title}</h2>
                {include.body ? <Rich text={include.body} /> : null}
                <ul className="doc-points">
                  {include.items?.map((item) => (
                    <li key={item.title}>
                      <h3>{item.title}</h3>
                      <Rich text={item.body} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {rest.map((section) => (
              <section key={section.id} id={section.id}>
                <h2>{section.title}</h2>
                {section.body ? <Rich text={section.body} /> : null}
              </section>
            ))}
          </aside>
        </div>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
