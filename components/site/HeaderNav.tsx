"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The nav row: aria-current on the page you are on, resolved on the client. */
export function HeaderNav({
  links,
  className,
  listClassName,
  itemClassName,
}: {
  links: { label: string; href: string }[];
  className?: string;
  listClassName?: string;
  itemClassName?: string;
}) {
  const pathname = usePathname();
  return (
    <nav className={className} aria-label="Site">
      <ul className={listClassName}>
        {links.map((link) => {
          const current = pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href));
          return (
            <li key={link.href} className={itemClassName}>
              <Link href={link.href} aria-current={current ? "page" : undefined}>
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
