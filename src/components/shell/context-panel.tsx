"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * 3.0 · 右侧上下文面板
 *
 * 只在 ≥1280px 出现（小屏让位给主工作区），面板可收起为窄条；
 * 展开/收起状态写 localStorage（kg_context_panel），跨页面保持一致。
 * 内容由各页面以真实数据传入，不在这里造假数据。
 */

const STORAGE_KEY = "kg_context_panel";

export function ContextPanel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "0") setOpen(false);
    } catch {
      // 隐私模式下忽略
    }
  }, []);

  function toggle() {
    const next = !open;
    setOpen(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // 隐私模式下忽略
    }
  }

  return (
    <aside
      aria-label="上下文面板"
      className={cn("hidden shrink-0 xl:block", open ? "w-[268px]" : "w-[56px]")}
    >
      <div className="sticky top-[84px] space-y-3">
        <div className="panel flex items-center justify-between gap-2 px-3 py-2">
          {open ? (
            <span className="text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">{title}</span>
          ) : null}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-label={open ? "收起上下文面板" : "展开上下文面板"}
            className="ml-auto rounded-md px-1.5 py-1 text-[10.5px] text-[var(--text-2)] transition hover:bg-[rgba(148,163,184,0.1)] hover:text-[var(--text)]"
          >
            {open ? "收起" : "面板"}
          </button>
        </div>
        {open ? <div className="space-y-3">{children}</div> : null}
      </div>
    </aside>
  );
}

export function ContextSection({
  title,
  href,
  hrefLabel = "查看",
  hint,
  children,
}: {
  title: string;
  href?: string;
  hrefLabel?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">{title}</h3>
        {href ? (
          <Link href={href} className="text-[10.5px] text-[#a5b4fc] transition hover:text-[var(--text)]">
            {hrefLabel}
          </Link>
        ) : null}
      </div>
      <div className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed text-[var(--text-2)]">{children}</div>
      {hint ? <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--text-3)]">{hint}</p> : null}
    </section>
  );
}

export function ContextStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[var(--text-3)]">{label}</span>
      <span className="text-[12px] font-medium text-[var(--text)]">{value}</span>
    </div>
  );
}