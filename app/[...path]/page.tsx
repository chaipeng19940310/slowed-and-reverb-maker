import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteConfig, resolveRoute, normalizeRoutePath, localePublicPath, isPreviewDeployment } from "@/lib/site-config";
import { loadPageContent } from "@/lib/content-loader";
import { PageRenderer } from "@/components/PageRenderer";

type Params = { path: string[] };

export async function generateStaticParams() {
  // Primary inner pages plus every locale page. The locale homepage is an
  // inner path here ("/es/" -> ["es"]), so it is never filtered out.
  const primary = siteConfig.routes
    // A route entry without a contentKey is a configured non-page path (an
    // API route a CTA promises, e.g. /api/pay/checkout/): never a page, so it
    // is not exported here and cannot shadow the Worker's API route.
    .filter((r) => normalizeRoutePath(r.path) !== "/" && typeof r.contentKey === "string")
    .map((r) => ({ path: r.path.split("/").filter(Boolean) }));
  const locales = (siteConfig.locales ?? []).flatMap((locale) =>
    locale.routes.map((r) => ({ path: localePublicPath(locale.code, r.path).split("/").filter(Boolean) })));
  return [...primary, ...locales];
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { path } = await params;
  const resolved = resolveRoute("/" + (path?.join("/") ?? ""));
  const route = resolved?.route;
  const content = route ? await loadPageContent(route.contentKey, route) : null;
  return {
    // The same chain PageRenderer uses for pageTitle/pageDescription.
    title: content?.title || route?.title || content?.h1 || siteConfig.title,
    description: (content?.description || route?.description || content?.heroText || content?.h1 || siteConfig.description || "").slice(0, 300),
    // Next injects this as the first <meta name="robots">. PageRenderer also
    // emits one. They must agree: a preview that leads with index,follow fails
    // tech-seo (QA reads the first tag) and can leak a preview into the index.
    robots: isPreviewDeployment()
      ? { index: false, follow: false }
      : { index: route?.index ?? true, follow: true },
  };
}

export default async function CatchAllPage({ params }: { params: Promise<Params> }) {
  const { path } = await params;
  const resolved = resolveRoute("/" + (path?.join("/") ?? ""));
  // Configured non-page paths (no contentKey) are Worker API routes, not pages.
  if (!resolved || typeof resolved.route.contentKey !== "string") return notFound();
  const content = await loadPageContent(resolved.route.contentKey, resolved.route);
  return <PageRenderer route={resolved.route} content={content} config={siteConfig} locale={resolved.locale ?? undefined} />;
}
