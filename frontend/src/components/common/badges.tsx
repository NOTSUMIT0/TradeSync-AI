import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Mail,
  MinusCircle,
  XCircle,
} from "lucide-react";
import type {
  ConfirmationStatus,
  DocumentFormat,
  ExceptionStatus,
  FieldStatus,
  MatchStatus,
  Priority,
  RiskLevel,
  TransactionType,
} from "@/types";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function MatchStatusBadge({ status }: { status: MatchStatus }) {
  switch (status) {
    case "matched":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" /> Matched
        </Badge>
      );
    case "exception":
      return (
        <Badge variant="danger">
          <AlertOctagon className="h-3 w-3" /> Exception
        </Badge>
      );
    case "review":
      return (
        <Badge variant="warning">
          <AlertTriangle className="h-3 w-3" /> Review
        </Badge>
      );
    case "pending":
      return (
        <Badge variant="neutral">
          <Clock className="h-3 w-3" /> Awaiting
        </Badge>
      );
  }
}

export const RISK_STYLES: Record<
  RiskLevel,
  { badge: BadgeProps["variant"]; dot: string; text: string }
> = {
  critical: { badge: "critical", dot: "bg-critical-400", text: "text-critical-300" },
  high: { badge: "danger", dot: "bg-critical-400", text: "text-critical-400" },
  medium: { badge: "warning", dot: "bg-caution-400", text: "text-caution-400" },
  low: { badge: "success", dot: "bg-positive-400", text: "text-positive-400" },
};

export function RiskBadge({
  level,
  showDot = true,
}: {
  level: RiskLevel;
  showDot?: boolean;
}) {
  const style = RISK_STYLES[level];
  return (
    <Badge variant={style.badge} className="capitalize">
      {showDot ? <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} /> : null}
      {level}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
        priority === "P1"
          ? "border-critical-500/40 bg-critical-500/15 text-critical-300"
          : priority === "P2"
            ? "border-critical-500/25 bg-critical-500/10 text-critical-400"
            : priority === "P3"
              ? "border-caution-500/25 bg-caution-500/10 text-caution-400"
              : "border-white/[0.08] bg-white/[0.04] text-slate-400",
      )}
    >
      {priority}
    </span>
  );
}

export function ExceptionStatusBadge({ status }: { status: ExceptionStatus }) {
  switch (status) {
    case "open":
      return (
        <Badge variant="danger">
          <span className="h-1.5 w-1.5 rounded-full bg-critical-400" /> Open
        </Badge>
      );
    case "in_review":
      return (
        <Badge variant="neutral">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> In review
        </Badge>
      );
    case "escalated":
      return (
        <Badge variant="critical">
          <AlertOctagon className="h-3 w-3" /> Escalated
        </Badge>
      );
    case "resolved":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" /> Resolved
        </Badge>
      );
  }
}

export function ConfirmationStatusBadge({
  status,
}: {
  status: ConfirmationStatus;
}) {
  switch (status) {
    case "pending_approval":
      return (
        <Badge variant="warning">
          <Clock className="h-3 w-3" /> Pending approval
        </Badge>
      );
    case "approved":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" /> Approved
        </Badge>
      );
    case "generated":
      return (
        <Badge variant="neutral">
          <FileText className="h-3 w-3" /> Generated
        </Badge>
      );
  }
}

export function FieldStatusBadge({ status }: { status: FieldStatus }) {
  switch (status) {
    case "match":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-positive-400">
          <CheckCircle2 className="h-3 w-3" /> Exact
        </span>
      );
    case "partial":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-caution-400">
          <AlertTriangle className="h-3 w-3" /> Tolerance
        </span>
      );
    case "mismatch":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-critical-400">
          <XCircle className="h-3 w-3" /> Mismatch
        </span>
      );
    case "missing":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
          <MinusCircle className="h-3 w-3" /> Missing
        </span>
      );
  }
}

export function ConfidencePill({
  value,
  size = "md",
}: {
  value: number | null;
  size?: "sm" | "md";
}) {
  if (value === null) {
    return <span className="text-[11px] text-slate-500">-</span>;
  }
  const tone =
    value >= 95
      ? "text-positive-400"
      : value >= 80
        ? "text-caution-400"
        : "text-critical-400";
  const bg =
    value >= 95
      ? "bg-positive-500/10 border-positive-500/20"
      : value >= 80
        ? "bg-caution-500/10 border-caution-500/20"
        : "bg-critical-500/10 border-critical-500/20";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded border font-medium tabular-nums",
        bg,
        tone,
        size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
      )}
    >
      <span className="relative h-1.5 w-6 overflow-hidden rounded-full bg-white/10">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-current"
          style={{ width: `${value}%` }}
        />
      </span>
      {value}%
    </span>
  );
}

export function FormatBadge({ format }: { format: DocumentFormat }) {
  const icon =
    format === "XLSX" || format === "CSV" ? (
      <FileSpreadsheet className="h-3 w-3" />
    ) : format === "EML" ? (
      <Mail className="h-3 w-3" />
    ) : format === "SWIFT" ? (
      <FileCode2 className="h-3 w-3" />
    ) : (
      <FileText className="h-3 w-3" />
    );
  return (
    <Badge variant="outline" className="font-mono text-[10px]">
      {icon} {format}
    </Badge>
  );
}

export function DirectionBadge({ side }: { side: TransactionType }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        side === "Buy"
          ? "bg-positive-500/10 text-positive-400"
          : "bg-critical-500/10 text-critical-400",
      )}
    >
      {side}
    </span>
  );
}
