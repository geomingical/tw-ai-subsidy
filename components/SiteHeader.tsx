"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/", label: "目錄" },
  { href: "/coverage", label: "涵蓋範圍" },
];

export function SiteHeader() {
  const pathname = usePathname();
  return (
    <header className="mx-auto max-w-page px-5 sm:px-8">
      <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-3 pt-6">
        <Link href="/" className="k !text-terra hover:!text-ink">
          台灣政府 AI 補助目錄
        </Link>
        <nav aria-label="主要" className="flex items-baseline gap-5 text-[13.5px] leading-none">
          {links.map((link) => {
            const current = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={`border-b pb-1 tracking-[0.08em] transition-colors ${
                  current ? "border-slate text-ink" : "border-transparent text-muted hover:text-terra"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
