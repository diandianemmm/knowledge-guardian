"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronDown, Menu, Rabbit, X } from "@/components/icons";
import { siteConfig, siteLinkState } from "@/lib/site-config";
import { SITE_NAV } from "@/lib/site-content";

/**
 * 官网壳层（3.2.1 MAX）：顶部导航（含移动端菜单）、回到顶部、品牌页脚。
 *
 * 全部交互都有真实结果：菜单点击真的展开、回到顶部真的滚动、外部链接按配置渲染，
 * 没有配置的入口不会伪装成可用按钮。
 */
export function SiteShell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const github = siteLinkState("githubRepoUrl");

  // 回到顶部：自己用 rAF 驱动。
  // 不用原生 scrollTo({behavior:"smooth"}) —— 实测会被滚动事件引起的重渲染打断，停在半途（450/900）。
  const scrollToTop = () => {
    const start = window.scrollY;
    if (start <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo(0, 0);
      return;
    }
    const duration = Math.min(420, 200 + start * 0.1);
    const begin = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - begin) / duration);
      const eased = 1 - (1 - progress) ** 3;
      window.scrollTo(0, Math.round(start * (1 - eased)));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
      setShowTop(window.scrollY > 480);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="site-root min-h-screen bg-[var(--bg)] text-[var(--text-1)]">
      <a
        href="#site-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded focus:bg-[var(--surface-3)] focus:px-3 focus:py-2 focus:text-[13px]"
      >
        跳到主要内容
      </a>

      <header
        className={`sticky top-0 z-30 border-b transition-colors ${
          scrolled ? "border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur" : "border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)]">
              <Rabbit size={16} />
            </span>
            <span>{siteConfig.name}</span>
            <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--text-3)]">
              v{siteConfig.version}
            </span>
          </Link>

          <nav aria-label="站点主导航" className="hidden items-center gap-5 text-[13px] text-[var(--text-2)] md:flex">
            {SITE_NAV.map((link) => (
              <Link key={link.href} href={link.href} className="transition-colors hover:text-[var(--text-1)]">
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 text-[13px]">
            {github.configured ? (
              <a
                href={github.url}
                target="_blank"
                rel="noreferrer"
                className="hidden rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-[var(--text-2)] md:inline-flex"
              >
                GitHub
              </a>
            ) : null}
            <Link href="/login" className="hidden rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-[var(--text-2)] hover:text-[var(--text-1)] md:inline-flex">
              登录
            </Link>
            <Link
              href="/register"
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              开始使用
            </Link>
            <button
              type="button"
              data-site-menu-toggle
              aria-expanded={menuOpen}
              aria-controls="site-mobile-nav"
              aria-label={menuOpen ? "关闭菜单" : "打开菜单"}
              onClick={() => setMenuOpen((value) => !value)}
              className="rounded-md border border-[var(--border-strong)] p-1.5 text-[var(--text-2)] md:hidden"
            >
              {menuOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>
        </div>

        <div id="site-mobile-nav" hidden={!menuOpen} className="border-t border-[var(--border)] bg-[var(--bg)] md:hidden">
          <nav aria-label="移动端站点导航" className="mx-auto grid max-w-6xl gap-1 px-4 py-3 text-[14px]">
            {SITE_NAV.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-md px-2 py-2.5 text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text-1)]"
              >
                {link.label}
              </Link>
            ))}
            <Link href="/login" onClick={() => setMenuOpen(false)} className="rounded-md px-2 py-2.5 text-[var(--text-2)]">
              登录 / 进入工作台
            </Link>
          </nav>
        </div>
      </header>

      <main id="site-main">{children}</main>

      <footer className="border-t border-[var(--border)] py-10">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid gap-8 text-[13px] md:grid-cols-4">
            <div>
              <p className="text-[14px] font-semibold">{siteConfig.name}</p>
              <p className="mt-2 leading-6 text-[var(--text-3)]">
                {siteConfig.englishName} v{siteConfig.version}
                <br />
                AI 原生个人知识管理与智能记忆系统
              </p>
            </div>
            <div>
              <p className="text-[var(--text-2)]">产品</p>
              <ul className="mt-2 space-y-1.5 text-[var(--text-3)]">
                <li><Link href="/features" className="hover:text-[var(--text-1)]">功能总览</Link></li>
                <li><Link href="/downloads" className="hover:text-[var(--text-1)]">下载中心</Link></li>
                <li><Link href="/login" className="hover:text-[var(--text-1)]">进入工作台</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-[var(--text-2)]">资源</p>
              <ul className="mt-2 space-y-1.5 text-[var(--text-3)]">
                <li><Link href="/docs" className="hover:text-[var(--text-1)]">文档中心</Link></li>
                <li><Link href="/changelog" className="hover:text-[var(--text-1)]">更新日志</Link></li>
                <li><Link href="/faq" className="hover:text-[var(--text-1)]">常见问题</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-[var(--text-2)]">开源</p>
              <ul className="mt-2 space-y-1.5 text-[var(--text-3)]">
                <li>
                  {github.configured ? (
                    <a href={github.url} target="_blank" rel="noreferrer" className="hover:text-[var(--text-1)]">GitHub 仓库</a>
                  ) : (
                    <span>GitHub 未配置（{github.env}）</span>
                  )}
                </li>
                <li><Link href="/about" className="hover:text-[var(--text-1)]">关于项目</Link></li>
              </ul>
            </div>
          </div>
          <p className="mt-8 border-t border-[var(--border)] pt-4 text-[12px] text-[var(--text-3)]">
            {siteConfig.name} · {siteConfig.englishName} v{siteConfig.version} · 数据默认存储在本机 SQLite · 许可证以发布方确认为准
          </p>
        </div>
      </footer>

      <button
        type="button"
        data-site-backtop
        hidden={!showTop}
        onClick={scrollToTop}
        className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2 text-[12px] text-[var(--text-2)] shadow-sm hover:text-[var(--text-1)]"
      >
        <ChevronDown size={13} className="rotate-180" />
        回到顶部
      </button>
    </div>
  );
}