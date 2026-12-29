import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ProseSections, BackToTool, Rich } from "./rich";

export default function TermsPage({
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
      <main id="main" className="page-shell"><article>
        <header className="doc-hero">
          <h1>{content.h1}</h1>
          <Rich text={content.heroText} className="lede" />
        </header>
        <div className="doc-body">
          <ProseSections sections={content.sections} />
        </div>
        <BackToTool
          label="Back to the maker"
          line="Read enough? Put the terms to work on a track."
        />
      </article></main>
      <SiteFooter config={config} />
    </div>
  );
}
