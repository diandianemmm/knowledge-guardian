import { cn } from "@/lib/utils";
import { AlertCircle, Loader2 } from "@/components/icons";

export function EmptyState({
  icon,
  title,
  desc,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  desc?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]">
          {icon}
        </div>
      ) : null}
      <p className="text-[14px] font-medium text-[var(--text)]">{title}</p>
      {desc ? <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-[var(--text-2)]">{desc}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "加载失败",
  message,
  onRetry,
  children,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[rgba(239,68,68,0.24)] bg-[rgba(239,68,68,0.06)] px-5 py-8 text-center">
      <AlertCircle size={20} className="text-[var(--err)]" />
      <p className="mt-2 text-[13.5px] font-medium text-[var(--text)]">{title}</p>
      {message ? <p className="mt-1 text-[12px] text-[var(--text-2)]">{message}</p> : null}
      {children}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 rounded-lg border border-[rgba(239,68,68,0.3)] px-3 py-1.5 text-[12px] text-[var(--err)] transition hover:bg-[rgba(239,68,68,0.12)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          重试
        </button>
      ) : null}
    </div>
  );
}

export function LoadingState({ label = "加载中…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-[var(--text-2)]">
      <Loader2 size={16} className="animate-spin" />
      {label}
    </div>
  );
}

const tones: Record<string, string> = {
  neutral: "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]",
  ice: "border-[rgba(34,211,238,0.24)] bg-[rgba(34,211,238,0.10)] text-[#67E8F9]",
  aurora: "border-[rgba(34,197,94,0.26)] bg-[rgba(34,197,94,0.10)] text-[#86EFAC]",
  violet: "border-[rgba(167,139,250,0.26)] bg-[rgba(167,139,250,0.10)] text-[var(--violet)]",
  danger: "border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.10)] text-[#FCA5A5]",
  warning: "border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.10)] text-[#FCD34D]",
};

export function Badge({
  children,
  tone = "neutral",
  className,
  "data-testid": testId,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "ice" | "aurora" | "violet" | "danger" | "warning";
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1 rounded-[6px] border px-1.5 py-0.5 text-[10.5px] leading-[16px]",
        tones[tone] ?? tones.neutral,
        className,
      )}
    >
      {children}
    </span>
  );
}