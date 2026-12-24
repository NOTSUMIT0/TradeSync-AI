import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  label: string;
  value: string;
  sub?: string;
  icon: ReactNode;
  trend?: { value: string; direction: "up" | "down" | "flat"; positive?: boolean };
  tone?: "default" | "positive" | "warning" | "danger" | "accent";
  compact?: boolean;
  onClick?: () => void;
}

const toneStyles = {
  default: "text-slate-300 bg-white/[0.04] border-white/[0.08]",
  positive: "text-positive-400 bg-positive-500/[0.08] border-positive-500/20",
  warning: "text-caution-400 bg-caution-500/[0.08] border-caution-500/20",
  danger: "text-critical-400 bg-critical-500/[0.08] border-critical-500/20",
  accent: "text-slate-200 bg-white/[0.05] border-white/[0.1]",
};

export function KpiCard({
  label,
  value,
  sub,
  icon,
  trend,
  tone = "default",
  compact = false,
  onClick,
}: KpiCardProps) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={cn(
        "group relative w-full overflow-hidden rounded-lg border border-white/[0.07] bg-ink-900 text-left shadow-card",
        compact ? "p-3" : "p-4 sm:p-4",
        onClick &&
          "transition duration-150 hover:border-white/[0.14] hover:bg-ink-850 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p
          className={cn(
            "font-medium leading-tight text-slate-500",
            compact ? "text-[10px]" : "text-[11px]",
          )}
        >
          {label}
        </p>
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-md border",
            compact ? "h-6 w-6" : "h-7 w-7",
            toneStyles[tone],
          )}
        >
          {icon}
        </span>
      </div>
      <p
        className={cn(
          "font-semibold leading-none tracking-tight text-white tabular-nums",
          compact ? "mt-2 text-[20px]" : "mt-3 text-[24px]",
        )}
      >
        {value}
      </p>
      <div
        className={cn(
          "flex items-center gap-1.5 text-[10px]",
          compact ? "mt-1.5" : "mt-2.5",
        )}
      >
        {trend ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 font-medium",
              trend.direction === "flat"
                ? "text-slate-500"
                : trend.positive === false
                  ? "text-critical-400"
                  : "text-positive-400",
            )}
          >
            {trend.direction === "up" ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : trend.direction === "down" ? (
              <ArrowDownRight className="h-3 w-3" />
            ) : (
              <Minus className="h-3 w-3" />
            )}
            {trend.value}
          </span>
        ) : null}
        {sub ? <span className="truncate text-slate-500">{sub}</span> : null}
      </div>
    </Tag>
  );
}
