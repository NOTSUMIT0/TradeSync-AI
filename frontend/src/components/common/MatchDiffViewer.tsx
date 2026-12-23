import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  MinusCircle,
  XCircle,
} from "lucide-react";
import type { FieldComparison, FieldStatus } from "@/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

interface MatchDiffViewerProps {
  fields: FieldComparison[];
  defaultDifferencesOnly?: boolean;
  className?: string;
}

interface RowStyle {
  left: string;
  right: string;
  label: string;
  tone: string;
}

const ROW_STYLES: Record<FieldStatus, RowStyle> = {
  match: {
    left: "bg-transparent text-slate-300",
    right: "bg-transparent text-slate-300",
    label: "Aligned",
    tone: "text-positive-400",
  },
  partial: {
    left: "bg-caution-500/[0.08] text-caution-200",
    right: "bg-caution-500/[0.10] text-caution-100",
    label: "Within tolerance",
    tone: "text-caution-400",
  },
  mismatch: {
    left: "bg-critical-500/[0.12] text-critical-200",
    right: "bg-positive-500/[0.09] text-positive-200",
    label: "Mismatch",
    tone: "text-critical-400",
  },
  missing: {
    left: "bg-transparent text-slate-400",
    right: "bg-caution-500/[0.08] text-caution-200",
    label: "Missing",
    tone: "text-caution-400",
  },
};

function displayValue(value: string | undefined | null): string {
  if (value === undefined || value === null || value === "") return "∅ missing";
  return value;
}

function methodLabel(method: string | undefined): string | null {
  if (!method) return null;
  return method.replace(/_/g, " ");
}

/**
 * Git-diff-style comparison between the internal trade record (old / book of
 * record) and the extracted external confirmation (new / broker evidence).
 * Rows are coloured like a code diff: internal side red for mismatches, the
 * extracted side green for differences, amber for tolerance/missing values.
 */
export function MatchDiffViewer({
  fields,
  defaultDifferencesOnly = false,
  className,
}: MatchDiffViewerProps) {
  const [differencesOnly, setDifferencesOnly] = useState(defaultDifferencesOnly);

  const summary = useMemo(
    () => ({
      total: fields.length,
      aligned: fields.filter((field) => field.status === "match").length,
      changed: fields.filter(
        (field) => field.status === "mismatch" || field.status === "partial",
      ).length,
      missing: fields.filter((field) => field.status === "missing").length,
    }),
    [fields],
  );

  const visibleFields = useMemo(() => {
    if (!differencesOnly) return fields;
    return fields.filter((field) => field.status !== "match");
  }, [differencesOnly, fields]);

  if (fields.length === 0) {
    return (
      <div
        className={cn(
          "rounded-lg border border-white/[0.06] bg-ink-950/60 px-4 py-8 text-center",
          className,
        )}
      >
        <GitCompareArrows className="mx-auto h-5 w-5 text-slate-600" />
        <p className="mt-2 text-xs font-medium text-slate-300">
          No comparison fields available
        </p>
        <p className="mt-1 text-[10px] text-slate-500">
          A match result with deterministic field comparisons is required to
          render the diff.
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-white/[0.07] bg-[#080b10]",
        className,
      )}
      data-testid="match-diff-viewer"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-[10px]">
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-300">
            <GitCompareArrows className="h-3.5 w-3.5 text-accent-300" />
            match.diff
          </span>
          <span className="rounded border border-positive-500/20 bg-positive-500/[0.08] px-1.5 py-0.5 font-mono text-[9px] text-positive-300">
            {summary.aligned} aligned
          </span>
          <span className="rounded border border-critical-500/20 bg-critical-500/[0.08] px-1.5 py-0.5 font-mono text-[9px] text-critical-300">
            {summary.changed} changed
          </span>
          <span className="rounded border border-caution-500/20 bg-caution-500/[0.08] px-1.5 py-0.5 font-mono text-[9px] text-caution-300">
            {summary.missing} missing
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDifferencesOnly((value) => !value)}
          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-1 text-[10px] font-medium text-slate-400 transition hover:border-accent-500/30 hover:text-accent-200"
        >
          {differencesOnly ? (
            <>
              <ChevronDown className="h-3 w-3" /> Show all {summary.total} fields
            </>
          ) : (
            <>
              <ChevronUp className="h-3 w-3" /> Differences only
            </>
          )}
        </button>
      </div>

      <div className="scrollbar-thin overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[3rem_10rem_minmax(0,1fr)_minmax(0,1fr)_8.5rem] border-b border-white/[0.06] bg-white/[0.015] font-mono text-[9px] uppercase tracking-[0.08em] text-slate-600">
            <span className="px-2 py-2">@@</span>
            <span className="px-2 py-2">Field</span>
            <span className="border-l border-white/[0.04] bg-critical-500/[0.04] px-3 py-2 text-critical-300">
              - Internal book
            </span>
            <span className="border-l border-white/[0.04] bg-positive-500/[0.04] px-3 py-2 text-positive-300">
              + Extracted confirmation
            </span>
            <span className="border-l border-white/[0.04] px-2 py-2 text-right">
              Result
            </span>
          </div>

          {visibleFields.length === 0 ? (
            <div className="flex items-center justify-center gap-2 px-4 py-8 text-[11px] text-positive-400">
              <CheckCircle2 className="h-4 w-4" /> All fields are aligned — no
              differences to display.
            </div>
          ) : (
            visibleFields.map((field, index) => {
              const style = ROW_STYLES[field.status];
              const method = methodLabel(field.method);
              return (
                <div
                  key={`${field.field}-${index}`}
                  className="grid grid-cols-[3rem_10rem_minmax(0,1fr)_minmax(0,1fr)_8.5rem] border-b border-white/[0.04] last:border-b-0"
                >
                  <span className="select-none px-2 py-2.5 font-mono text-[10px] tabular-nums text-slate-600">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="px-2 py-2.5">
                    <p className="font-mono text-[10px] font-medium text-slate-300">
                      {field.field}
                    </p>
                    {method ? (
                      <p className="mt-0.5 font-mono text-[8px] uppercase tracking-wide text-slate-600">
                        {method}
                        {typeof field.score === "number"
                          ? ` · ${Math.round(field.score)}%`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      "flex items-start gap-2 border-l border-white/[0.04] px-3 py-2.5 font-mono text-[10px] leading-relaxed",
                      style.left,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="select-none opacity-70"
                    >
                      {field.status === "match" ? " " : "-"}
                    </span>
                    <span className="break-words tabular-nums">
                      {displayValue(field.internal)}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "flex items-start gap-2 border-l border-white/[0.04] px-3 py-2.5 font-mono text-[10px] leading-relaxed",
                      style.right,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="select-none opacity-70"
                    >
                      {field.status === "match" ? " " : "+"}
                    </span>
                    <span className="min-w-0 break-words tabular-nums">
                      {displayValue(field.broker)}
                      {field.difference ? (
                        <span className="mt-1 block text-[9px] text-slate-500">
                          Δ {field.difference}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="flex flex-col items-end gap-1 border-l border-white/[0.04] px-2 py-2.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 font-mono text-[9px] font-medium uppercase tracking-wide",
                        style.tone,
                      )}
                    >
                      {field.status === "match" ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : field.status === "missing" ? (
                        <MinusCircle className="h-3 w-3" />
                      ) : (
                        <XCircle className="h-3 w-3" />
                      )}
                      {style.label}
                    </span>
                    {field.status !== "match" ? (
                      <Badge
                        variant={
                          field.status === "mismatch"
                            ? "danger"
                            : field.status === "partial"
                              ? "warning"
                              : "neutral"
                        }
                        className="px-1.5 py-0 text-[8px]"
                      >
                        {field.status}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
