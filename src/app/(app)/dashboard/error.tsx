"use client";

import { useEffect } from "react";
import { AlertCircle, Refresh } from "@/components/icons";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("dashboard.render_failed", error);
  }, [error]);

  return (
    <div className="panel mx-auto mt-6 max-w-xl p-6" role="alert" data-testid="dash-error">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(239,68,68,0.35)] bg-[rgba(239,68,68,0.08)] text-[var(--err)]">
          <AlertCircle size={17} />
        </span>
        <div className="min-w-0">
          <h1 className="text-[15px] font-semibold text-[var(--text)]">驾驶舱数据加载失败</h1>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">
            统计查询没有成功返回，页面不会展示占位数字。可以重试，或稍后刷新再看。
          </p>
          {error.digest ? <p className="mt-1 text-[10.5px] text-[var(--text-3)]">错误编号 {error.digest}</p> : null}
          <button
            type="button"
            onClick={reset}
            className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-white transition hover:bg-[var(--accent-hover)]"
          >
            <Refresh size={13} /> 重新加载
          </button>
        </div>
      </div>
    </div>
  );
}