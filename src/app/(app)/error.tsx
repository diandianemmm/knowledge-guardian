"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, Refresh } from "@/components/icons";

/**
 * 应用级错误边界：所有未单独提供 error.tsx 的路由共用。
 * 不展示假数据，只说明失败、保留错误编号并提供重试与返回入口。
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("app.render_failed", error);
  }, [error]);

  return (
    <div className="panel mx-auto mt-6 max-w-xl p-6" role="alert" data-testid="app-error">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[rgba(239,68,68,0.35)] bg-[rgba(239,68,68,0.08)] text-[var(--err)]">
          <AlertCircle size={17} />
        </span>
        <div className="min-w-0">
          <h1 className="text-[15px] font-semibold text-[var(--text)]">页面加载失败</h1>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">
            这次请求没有成功返回，页面不会用占位内容冒充结果。可以重试，或先回到智能驾驶舱。
          </p>
          {error.digest ? <p className="mt-1 text-[10.5px] text-[var(--text-3)]">错误编号 {error.digest}</p> : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-white transition hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <Refresh size={13} /> 重新加载
            </button>
            <Link
              href="/dashboard"
              className="inline-flex h-8 items-center rounded-[8px] border border-[var(--border)] px-3 text-[12px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              返回驾驶舱
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}