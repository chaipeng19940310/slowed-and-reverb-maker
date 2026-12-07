"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "../../lib/site-config";
import { AccountArea } from "@/components/AccountArea";

/** The site's brand mark (drawn from the approved comp); used when no raster logo is set. */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        fill="#c22945"
        d="M9 35V12h10v23a7 7 0 0 0 14 0V19h9v16a16 16 0 0 1-33 0zm38-10h8v10a28 28 0 0 1-14 23l-4-7a20 20 0 0 0 10-16z"
      />
    </svg>
  );
}

function BrandLogo({ config }: { config: SiteConfig }) {
  if (config.brandLogo) {
    return <img src={config.brandLogo} alt="" className="brand-logo" width={30} height={30} />;
  }
  return <BrandMark />;
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const current = currentPath ?? pathname;
  return (
    <header className="shell-header">
      <div className="shell-header-inner">
        <Link href="/" className="shell-brand" aria-label={config.brandName}>
          <BrandLogo config={config} />
          <b>{config.brandName}</b>
        </Link>
        <nav className="shell-nav" aria-label="Main">
          <ul className="shell-nav-list">
            {config.nav.map((n) => (
              <li key={n.href}>
                <Link href={n.href} aria-current={current === n.href ? "page" : undefined}>
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="shell-header-end">
          <AccountArea />
          <Link href="/contact/" className="shell-contact-link" aria-current={current === "/contact/" ? "page" : undefined}>
            Contact
          </Link>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  return (
    <footer className="shell-footer">
      <div className="shell-footer-inner">
        <div className="footer-groups">
          {(config.footerGroups ?? []).map((group) => (
            <div key={group.title} className="footer-group">
              <p className="footer-group-title">{group.title}</p>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="footer-smallprint">
          <p>{config.footerNote}</p>
          {config.contactEmail ? (
            <p>
              Contact:{" "}
              <a href={`mailto:${config.contactEmail}`}>
                {config.contactEmail}
              </a>
            </p>
          ) : null}
          <p>
            Free plan on{" "}
            <a href="https://shipsite.ai" rel="noopener">
              ShipSite
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
