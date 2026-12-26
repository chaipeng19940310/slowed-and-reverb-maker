import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import PrivacyPage from "./PrivacyPage";
import GuidePage from "./GuidePage";
import PricingPage from "./PricingPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": PrivacyPage,
  "/make-a-song-slowed-and-reverb/": GuidePage,
  "/make-video-slowed-and-reverb/": GuidePage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": PrivacyPage,
  "/slow-and-reverb-generator/": HomePage,
  "/terms/": TermsPage,
};

