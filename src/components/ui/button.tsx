"use client";

import { cn } from "@/lib/utils";
import { Loader2 } from "@/components/icons";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-[var(--accent)] text-white font-medium shadow-[0_10px_28px_-16px_rgba(91,94,224,0.85),inset_0_1px_0_rgba(255,255,255,0.18)] hover:bg-[var(--accent-hover)]",
  secondary:
    "bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-3)]",
  ghost: "bg-transparent text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
  danger:
    "bg-[rgba(239,68,68,0.10)] text-[var(--danger-text)] border border-[rgba(239,68,68,0.26)] hover:bg-[rgba(239,68,68,0.16)] hover:border-[rgba(239,68,68,0.4)]",
  outline:
    "bg-transparent text-[var(--text-2)] border border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--text)]",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[12.5px] rounded-lg gap-1.5",
  md: "h-10 px-4 text-[13.5px] rounded-[10px] gap-2",
  lg: "h-11 px-5 text-[15px] rounded-xl gap-2",
  icon: "h-9 w-9 rounded-lg justify-center",
};

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
};

export function Button({
  className,
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-[120ms] ease-[cubic-bezier(.2,.8,.2,1)]",
        "focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]",
        "active:translate-y-[1px]",
        "disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0",
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin opacity-80" /> : null}
      {children}
    </button>
  );
}