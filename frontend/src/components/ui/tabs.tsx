import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface TabsProps<T extends string> {
  value: T;
  onValueChange: (value: T) => void;
  items: { value: T; label: string; count?: number; icon?: ReactNode }[];
  variant?: "underline" | "pills";
  className?: string;
}

export function Tabs<T extends string>({
  value,
  onValueChange,
  items,
  variant = "underline",
  className,
}: TabsProps<T>) {
  if (variant === "pills") {
    return (
      <div
        role="tablist"
        className={cn(
          "inline-flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.06] bg-ink-950/50 p-1",
          className,
        )}
      >
        {items.map((item) => (
          <button
            key={item.value}
            role="tab"
            aria-selected={value === item.value}
            onClick={() => onValueChange(item.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition",
              value === item.value
                ? "bg-white/[0.08] text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200",
            )}
          >
            {item.icon}
            {item.label}
            {typeof item.count === "number" ? (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] tabular-nums",
                  value === item.value
                    ? "bg-accent-500/15 text-accent-200"
                    : "bg-white/[0.06] text-slate-500",
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      className={cn(
        "flex items-center gap-5 overflow-x-auto border-b border-white/[0.06]",
        className,
      )}
    >
      {items.map((item) => (
        <button
          key={item.value}
          role="tab"
          aria-selected={value === item.value}
          onClick={() => onValueChange(item.value)}
          className={cn(
            "relative -mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 text-xs font-medium transition",
            value === item.value
              ? "border-accent-400 text-white"
              : "border-transparent text-slate-500 hover:text-slate-300",
          )}
        >
          {item.icon}
          {item.label}
          {typeof item.count === "number" ? (
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] tabular-nums text-slate-400">
              {item.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
