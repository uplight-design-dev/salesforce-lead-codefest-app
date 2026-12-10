"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { NAV_ITEMS } from "@/components/layout/nav-items";

/**
 * Compact top tabs shown only when the app is framed inside Uplight Labs
 * (the root layout flags framed pages with data-embedded; see globals.css).
 * Labs already has its own left rail, so the app's sidebar is hidden there.
 */
export function EmbedNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Lead Intelligence sections"
      className="embed-only shrink-0 gap-1 overflow-x-auto border-b border-border bg-white px-4 py-2"
    >
      {NAV_ITEMS.map(({ href, label }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-uplight-blue text-white" : "text-uplight-black/70 hover:bg-surface"
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
