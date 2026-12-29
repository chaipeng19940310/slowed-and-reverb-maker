import type { PageContent } from "../../lib/content";
import type { SiteConfig } from "../../lib/site-config";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { ProseSections, BackToTool, Rich } from "./rich";

export default function PrivacyPage({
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
          label="Open the maker"
          line="Your audio never leaves your device — see for yourself."
        />
      </article></main>
      <SiteFooter config={config} />
    </div>
  );
}
