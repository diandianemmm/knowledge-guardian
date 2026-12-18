import { cn } from "@/lib/utils";

export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="kg-logo" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="0.55" stopColor="#22C55E" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="35" height="35" rx="11" stroke="url(#kg-logo)" strokeWidth="1.4" opacity="0.55" />
      <path
        d="M12.5 11.5h9.2a3.8 3.8 0 0 1 3.8 3.8v13.2l-5.4-3-5.4 3V15.3a3.8 3.8 0 0 0-3.8-3.8Z"
        stroke="url(#kg-logo)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="14" r="2.4" fill="#22C55E" opacity="0.9" />
    </svg>
  );
}

export function BrandMark({
  size = "md",
  className,
  subtitle = true,
}: {
  size?: "md" | "lg";
  className?: string;
  subtitle?: boolean;
}) {
  const large = size === "lg";
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className={cn(
          "flex items-center justify-center rounded-2xl border border-[rgba(99,102,241,0.22)] bg-[rgba(99,102,241,0.07)]",
          large ? "h-12 w-12" : "h-9 w-9",
        )}
      >
        <LogoMark size={large ? 30 : 24} />
      </div>
      <div className="leading-tight">
        <p className={cn("font-semibold tracking-tight text-[var(--text)]", large ? "text-[19px]" : "text-[15px]")}>
          知识管家
        </p>
        {subtitle ? (
          <p className={cn("text-[var(--text-2)]", large ? "mt-1 text-[12px] tracking-[0.14em]" : "text-[10.5px] tracking-[0.16em]")}>
            KNOWLEDGE GUARDIAN
          </p>
        ) : null}
      </div>
    </div>
  );
}