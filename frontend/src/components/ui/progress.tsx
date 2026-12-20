import { cn } from "@/lib/utils";

interface ProgressProps {
  value: number;
  className?: string;
  indicatorClassName?: string;
  label?: string;
}

export function Progress({
  value,
  className,
  indicatorClassName,
  label,
}: ProgressProps) {
  const bounded = Math.max(0, Math.min(100, value));
  return (
    <div>
      {label ? (
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500">
          <span>{label}</span>
          <span className="tabular-nums text-slate-400">{Math.round(bounded)}%</span>
        </div>
      ) : null}
      <div
        className={cn(
          "h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]",
          className,
        )}
        role="progressbar"
        aria-valuenow={bounded}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn(
            "h-full rounded-full bg-accent-400 transition-[width] duration-500 ease-out",
            indicatorClassName,
          )}
          style={{ width: `${bounded}%` }}
        />
      </div>
    </div>
  );
}
