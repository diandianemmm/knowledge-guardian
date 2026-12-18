"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Brain, Home, Link2, Menu, Sparkles } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * 3.0 · 移动端底部导航（<768px）
 *
 * 五个高频入口（驾驶舱/知识/AI/记忆/链接）+ 「更多」：高频页面一步可达，其余导航仍走抽屉。
 * 768–1023px 仍用顶栏菜单按钮打开抽屉；≥1024px 用左侧主导航。
 */

const TABS = [
  { href: "/dashboard", label: "驾驶舱", icon: Home },
  { href: "/knowledge", label: "知识", icon: BookOpen },
  { href: "/ai", label: "AI", icon: Sparkles },
  { href: "/memories", label: "记忆", icon: Brain },
  { href: "/links", label: "链接", icon: Link2 },
];

export function MobileTabbar({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="移动端底部导航"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--sidebar)] pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="flex h-14 items-stretch">
        {TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] transition",
                active ? "text-[#a5b4fc]" : "text-[var(--text-3)] hover:text-[var(--text-2)]",
              )}
            >
              <tab.icon size={18} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          aria-label="更多导航"
          className="flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] text-[var(--text-3)] transition hover:text-[var(--text-2)]"
        >
          <Menu size={18} />
          <span>更多</span>
        </button>
      </div>
    </nav>
  );
}