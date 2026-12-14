import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type BadgeVariant =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "critical"
  | "outline";

const styles: Record<BadgeVariant, string> = {
  neutral: "border-white/[0.08] bg-white/[0.05] text-slate-300",
  accent: "border-accent-500/25 bg-accent-500/10 text-accent-200",
  success: "border-positive-500/25 bg-positive-500/10 text-positive-400",
  warning: "border-caution-500/25 bg-caution-500/10 text-caution-400",
  danger: "border-critical-500/25 bg-critical-500/10 text-critical-400",
  critical:
    "border-critical-500/40 bg-critical-500/15 text-critical-300 shadow-[0_0_16px_-6px_rgba(244,63,94,0.5)]",
  outline: "border-white/[0.12] bg-transparent text-slate-400",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = "neutral", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium leading-5",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
