import Link from "next/link";
import type { Metadata } from "next";
import { NAV_LINKS, siteConfig } from "@/lib/site-config";
import { Rabbit } from "@/components/icons";
import "./site.css";

export const metadata: Metadata = {
  title: { default: `${siteConfig.name} · ${siteConfig.englishName}`, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  openGraph: {
    title: `${siteConfig.name} · ${siteConfig.englishName}`,
    description: siteConfig.description,
    type: "website",
  },
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site-root min-h-screen bg-[var(--bg)] text-[var(--text-1)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Link href="/site" className="flex items-center gap-2 text-sm font-semibold">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)]">
              <Rabbit size={16} />
            </span>
            <span>{siteConfig.name}</span>
            <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--text-3)]">
              v{siteConfig.version}
            </span>
          </Link>
          <nav aria-label="站点主导航" className="hidden items-center gap-5 text-[13px] text-[var(--text-2)] md:flex">
            {NAV_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="transition-colors hover:text-[var(--text-1)]">
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-[13px]">
            <Link href="/login" className="rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]">
              登录
            </Link>
            <Link href="/register" className="rounded-md bg-[var(--accent)] px-3 py-1.5 font-medium text-white transition-colors hover:bg-[var(--accent-hover)]">
              开始使用
            </Link>
          </div>
        </div>
      </header>

      <main>{children}</main>

      <footer className="border-t border-[var(--border)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 text-[12.5px] text-[var(--text-3)] md:flex-row md:items-center md:justify-between">
          <p>
            {siteConfig.name} · {siteConfig.englishName} v{siteConfig.version} · 数据默认存储在本机 SQLite
          </p>
          <nav aria-label="页脚导航" className="flex flex-wrap gap-4">
            {NAV_LINKS.slice(1).map((link) => (
              <Link key={link.href} href={link.href} className="hover:text-[var(--text-2)]">
                {link.label}
              </Link>
            ))}
            <Link href="/login" className="hover:text-[var(--text-2)]">
              登录
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}