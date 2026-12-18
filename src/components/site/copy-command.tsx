"use client";

import { useState } from "react";
import { Check, Copy } from "@/components/icons";

/**
 * 命令/地址复制块（3.2.1 MAX 9.5：复制必须真正写剪贴板并给出反馈）
 *
 * 复制失败（非安全上下文、权限拒绝）如实提示「复制失败，请手动选择」，
 * 不显示「已复制」假成功。
 */
export function CopyCommand({ value, label }: { value: string; label?: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(value);
      setState("ok");
    } catch {
      setState("fail");
    }
    window.setTimeout(() => setState("idle"), 1800);
  };

  return (
    <div data-copy-block className="flex items-center gap-2">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded bg-[var(--surface-3)] px-2 py-1.5 font-mono text-[12.5px]">
        {value}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label={label ?? `复制 ${value}`}
        data-copy-button
        data-copy-state={state}
        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] px-2 py-1.5 text-[12px] text-[var(--text-2)] hover:text-[var(--text-1)]"
      >
        {state === "ok" ? <Check size={13} /> : <Copy size={13} />}
        {state === "ok" ? "已复制" : state === "fail" ? "复制失败" : "复制"}
      </button>
    </div>
  );
}