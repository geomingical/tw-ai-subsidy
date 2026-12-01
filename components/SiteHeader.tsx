import Link from "next/link";

const links = [
  { href: "/", label: "計畫目錄" },
  { href: "/coverage", label: "涵蓋範圍" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-line/80 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Link href="/" className="group flex items-center gap-3">
          <span className="seal-mark grid h-10 w-10 place-items-center rounded-md text-sm font-semibold tracking-widest text-paper">
            補
          </span>
          <span>
            <span className="block font-serif text-lg leading-tight text-ink">台灣政府 AI 補助</span>
            <span className="block text-xs text-muted">非官方整理・以機關公告為準</span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-3 py-1.5 text-ink/80 hover:bg-white hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
