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
          </div>
          <aside className="contact-aside">
            {content.sections.map((section) => (
              <section key={section.id} id={section.id}>
                <h2>{section.title}</h2>
                {section.body ? <Rich text={section.body} /> : null}
                {section.items?.length ? (
                  <ul className="doc-points">
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <h3>{item.title}</h3>
                        <Rich text={item.body} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </aside>
        </div>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
