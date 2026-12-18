"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AlertCircle, CheckCircle, Info, X } from "@/components/icons";
import { cn } from "@/lib/utils";

type ToastKind = "success" | "error" | "info";
type ToastItem = { id: number; kind: ToastKind; message: string };

const ToastContext = createContext<{
  toast: (message: string, kind?: ToastKind) => void;
}>({ toast: () => undefined });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback((message: string, kind: ToastKind = "info") => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(
      () => {
        setItems((prev) => prev.filter((item) => item.id !== id));
      },
      kind === "error" ? 6000 : 4000,
    );
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-5 sm:translate-x-0">
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            aria-live="polite"
            className={cn(
              "pointer-events-auto flex animate-[kgEnter_200ms_cubic-bezier(.2,.8,.2,1)] items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px]",
              "border-[var(--border-strong)] bg-[var(--surface-3)] text-[var(--text)] shadow-[var(--e2)]",
            )}
          >
            <span
              className={cn(
                "mt-0.5 shrink-0",
                item.kind === "success" && "text-[var(--ok)]",
                item.kind === "error" && "text-[var(--err)]",
                item.kind === "info" && "text-[var(--text-2)]",
              )}
            >
              {item.kind === "success" ? (
                <CheckCircle size={16} />
              ) : item.kind === "error" ? (
                <AlertCircle size={16} />
              ) : (
                <Info size={16} />
              )}
            </span>
            <p className="flex-1 leading-relaxed">{item.message}</p>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setItems((prev) => prev.filter((entry) => entry.id !== item.id))}
              className="mt-0.5 rounded p-0.5 text-[var(--text-3)] transition hover:text-[var(--text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}