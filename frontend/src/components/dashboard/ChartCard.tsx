import type { ReactNode } from "react";
import type { TooltipProps } from "recharts";
import { cn, formatNumber } from "@/lib/utils";

interface TooltipExtra {
  currency?: string;
  suffix?: string;
  compact?: boolean;
}

export function ChartTooltip({
  active,
  payload,
  label,
  currency,
  suffix,
  compact,
}: TooltipProps<number, string> & TooltipExtra) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-white/[0.1] bg-ink-850 px-3 py-2 shadow-popover">
      {label !== undefined ? (
        <p className="mb-1 text-[10px] font-medium text-slate-400">{label}</p>
      ) : null}
      <div className="space-y-1">
        {payload.map((item) => (
          <div
            key={`${item.dataKey ?? item.name}`}
            className="flex items-center justify-between gap-4 text-[11px]"
          >
            <span className="flex items-center gap-1.5 text-slate-400">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: item.color ?? "#d4d4d8" }}
              />
              {item.name}
            </span>
            <span className="font-medium tabular-nums text-slate-100">
              {typeof item.value === "number"
                ? currency
                  ? new Intl.NumberFormat("en-US", {
                      style: "currency",
                      currency,
                      notation: compact ? "compact" : "standard",
                      maximumFractionDigits: 1,
                    }).format(item.value)
                  : `${formatNumber(item.value, Number.isInteger(item.value) ? 0 : 1)}${suffix ?? ""}`
                : String(item.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ChartCardProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  footer?: ReactNode;
  bodyClassName?: string;
  compact?: boolean;
}

export function ChartCard({
  title,
  description,
  actions,
  children,
  className,
  footer,
  bodyClassName,
  compact = false,
}: ChartCardProps) {
  return (
    <section
      className={cn(
        "flex flex-col rounded-lg border border-white/[0.07] bg-ink-900 shadow-card",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-2 border-b border-white/[0.06]",
          compact ? "px-3.5 py-2.5" : "px-4 py-3 sm:px-5",
        )}
      >
        <div>
          <h2 className="text-[13px] font-semibold text-slate-100">{title}</h2>
          {description ? (
            <p className="mt-0.5 text-[11px] text-slate-500">{description}</p>
          ) : null}
        </div>
        {actions}
      </div>
      <div className={cn("flex-1", compact ? "p-3.5" : "p-4", bodyClassName)}>
        {children}
      </div>
      {footer ? (
        <div
          className={cn(
            "border-t border-white/[0.05] text-[10px] text-slate-500",
            compact ? "px-3.5 py-2" : "px-5 py-2.5",
          )}
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}

export function ChartLegend({
  items,
}: {
  items: { label: string; color: string; value?: string }[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      {items.map((item) => (
        <span
          key={item.label}
          className="inline-flex items-center gap-1.5 text-[10px] text-slate-500"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          {item.label}
          {item.value ? (
            <span className="font-medium tabular-nums text-slate-300">
              {item.value}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}
