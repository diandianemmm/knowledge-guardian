"use client";

import { useEffect } from "react";
import { X } from "@/components/icons";
import { cn } from "@/lib/utils";

export function Drawer({
  open,
  onClose,
  title,
  desc,
  children,
  footer,
  width = "max-w-[520px]",
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  desc?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  const label = typeof title === "string" ? title : "面板";

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-label={label} aria-modal="true">
      <button
        type="button"
        aria-label="关闭面板"
        className="absolute inset-0 animate-[kgFadeIn_160ms_ease-out] bg-[rgba(4,6,12,0.66)]"
        onClick={onClose}
      />
      <aside
        className={cn(
          "relative flex h-full w-full flex-col border-l border-[var(--border-strong)] bg-[var(--surface-1)] shadow-[var(--e3)]",
          "animate-[kgSlideIn_200ms_cubic-bezier(.2,.8,.2,1)]",
          width,
        )}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--text)]">{title}</h2>
            {desc ? <p className="mt-1 text-[11.5px] text-[var(--text-3)]">{desc}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded-[7px] p-1.5 text-[var(--text-3)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            <X size={17} />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <footer className="shrink-0 border-t border-[var(--border)] px-5 py-3">{footer}</footer>
        ) : null}
      </aside>
    </div>
  );
}