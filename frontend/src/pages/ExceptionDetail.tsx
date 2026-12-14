import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertOctagon,
  ArrowLeft,
  ArrowRight,
  BrainCircuit,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock4,
  FileText,
  Mail,
  MailCheck,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Wallet,
} from "lucide-react";
import type { ExceptionView } from "@/types";
import { useApp } from "@/store/AppStore";
import { getExceptionById } from "@/lib/selectors";
import {
  RECOMMENDED_ACTIONS,
} from "@/lib/matching";
import { buildExplanation, RISK_COPY } from "@/lib/explain";
import {
  cn,
  daysUntil,
  formatDate,
  formatDateTime,
  formatMoney,
  formatShortDate,
  formatUsdCompact,
  timeAgo,
} from "@/lib/utils";
import { usePageReady } from "@/lib/usePageReady";
import { PageHeader } from "@/components/common/PageHeader";
import { Button, buttonStyles } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Label, Select, Textarea, FieldError } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import {
  ExceptionStatusBadge,
  FieldStatusBadge,
  PriorityBadge,
  RiskBadge,
} from "@/components/common/badges";

type ActionMode = "assign" | "verify" | "escalate" | "correct" | "resolve";

interface ActionFormValues {
  reviewer?: string;
  note: string;
  confirm?: boolean;
}

const ACTION_COPY: Record<
  ActionMode,
  { title: string; description: string; submit: string; variant: "primary" | "danger" | "outline" }
> = {
  assign: {
    title: "Assign exception reviewer",
    description:
      "Assign this exception to an operations reviewer. Assignment is recorded with the acting user and timestamp.",
    submit: "Assign reviewer",
    variant: "primary",
  },
  verify: {
    title: "Request broker verification",
    description:
      "Log a verification request against the broker confirmation. The exception remains open until a reviewer records an outcome.",
    submit: "Send verification request",
    variant: "outline",
  },
  escalate: {
    title: "Escalate exception",
    description:
      "Raise this exception to the operations control desk. Escalation increases the risk score by four points and is fully audited.",
    submit: "Escalate exception",
    variant: "danger",
  },
  correct: {
    title: "Approve verified correction",
    description:
      "Apply the verified broker values to the internal trade record for mismatched fields. Previous and new values are preserved in the audit trail.",
    submit: "Approve correction",
    variant: "primary",
  },
  resolve: {
    title: "Mark exception resolved",
    description:
      "Close this exception without changing the internal trade record. Use this only after an alternative resolution has been evidenced.",
    submit: "Mark resolved",
    variant: "primary",
  },
};

export function ExceptionDetailPage() {
  const { exceptionId } = useParams<{ exceptionId: string }>();
  const { state, actions } = useApp();
  const { toast } = useToast();
  const ready = usePageReady(220);
  const [mode, setMode] = useState<ActionMode | null>(null);
  const [showAllFields, setShowAllFields] = useState(false);

  const exception = useMemo(
    () => (exceptionId ? getExceptionById(state, exceptionId) : undefined),
    [exceptionId, state],
  );

  if (!ready) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-80" />
        <Skeleton className="h-3 w-full max-w-xl" />
        <div className="grid gap-4 xl:grid-cols-3">
          <Skeleton className="h-96 xl:col-span-2" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (!exception) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <p className="text-sm font-medium text-slate-200">Exception not found</p>
          <p className="mt-1 text-xs text-slate-500">
            The exception may have been cleared when the demo dataset was reset.
          </p>
          <Link
            to="/exceptions"
            className={cn(buttonStyles("secondary", "md"), "mt-4")}
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to exception queue
          </Link>
        </div>
      </div>
    );
  }

  const trade = exception.internalTrade;
  const confirmation = exception.confirmation;
  const explanation = buildExplanation(
    exception.match,
    trade,
    confirmation,
    exception.riskScore,
    exception.riskLevel,
  );
  const days = daysUntil(exception.settlementDeadline);
  const urgency =
    days < 0
      ? `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"}`
      : days === 0
        ? "Due today"
        : days === 1
          ? "Due tomorrow"
          : `Due in ${days} days`;
  const isResolved = exception.status === "resolved";
  const visibleFields =
    exception.match.discrepancies.length > 0 && !showAllFields
      ? exception.match.discrepancies
      : exception.match.fields;
  const tradeAudit = state.auditLogs
    .filter(
      (event) =>
        event.tradeId === trade.tradeId ||
        event.description.includes(exception.id) ||
        event.description.includes(trade.tradeId),
    )
    .slice(0, 6);

  const handleAction = (values: ActionFormValues) => {
    if (!mode) return;
    const actor = state.settings.profile.name;
    switch (mode) {
      case "assign":
        actions.assignException(exception.id, values.reviewer ?? "", actor);
        toast({
          title: "Reviewer assigned",
          description: `${values.reviewer} is now accountable for ${exception.id}.`,
          type: "success",
        });
        break;
      case "verify":
        actions.requestBrokerVerification(exception.id, values.note, actor);
        toast({
          title: "Verification requested",
          description: "The broker verification request has been recorded.",
          type: "success",
        });
        break;
      case "escalate":
        actions.escalateException(exception.id, values.note, actor);
        toast({
          title: "Exception escalated",
          description: `${exception.id} has been raised to the control desk.`,
          type: "warning",
        });
        break;
      case "correct":
        actions.resolveException(exception.id, {
          applyCorrection: true,
          note: values.note,
          actor,
        });
        toast({
          title: "Correction approved",
          description:
            "Verified broker values were applied. The previous values remain in the audit trail.",
          type: "success",
        });
        break;
      case "resolve":
        actions.resolveException(exception.id, {
          applyCorrection: false,
          note: values.note,
          actor,
        });
        toast({
          title: "Exception resolved",
          description: `${exception.id} has been closed without changing the trade record.`,
          type: "success",
        });
        break;
    }
    setMode(null);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
        <Link to="/exceptions" className="transition hover:text-slate-300">
          Exception queue
        </Link>
        <ChevronRight className="h-3 w-3 text-slate-700" />
        <span className="font-mono text-slate-400">{exception.id}</span>
      </div>

      <PageHeader
        eyebrow="Exception investigation"
        title={exception.id}
        description={`${exception.category} on ${trade.tradeId} · ${trade.instrument.name} · ${trade.counterparty}`}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <ExceptionStatusBadge status={exception.status} />
            <PriorityBadge priority={exception.priority} />
            <RiskBadge level={exception.riskLevel} />
            <Badge variant="outline" className="font-mono text-[9px]">
              Risk {exception.riskScore}/100
            </Badge>
            {exception.assignedReviewer ? (
              <Badge variant="neutral">
                <UserPlus className="h-3 w-3" /> {exception.assignedReviewer}
              </Badge>
            ) : (
              <Badge variant="warning">Unassigned</Badge>
            )}
          </div>
        }
        actions={
          <>
            <Link to="/exceptions" className={buttonStyles("secondary", "md")}>
              <ArrowLeft className="h-3.5 w-3.5" /> Queue
            </Link>
            <Link
              to={`/trades/${trade.id}`}
              className={buttonStyles("primary", "md")}
            >
              Open trade <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        }
      />

      {isResolved ? (
        <div className="mb-4 flex flex-wrap items-start gap-3 rounded-xl border border-positive-500/20 bg-positive-500/[0.045] px-4 py-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-positive-400" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-positive-300">
              Exception resolved
              {exception.resolvedAt
                ? ` · ${formatDateTime(exception.resolvedAt)}`
                : ""}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
              {exception.resolution ??
                "The exception was closed after reviewer authorization."}
            </p>
          </div>
          <Badge variant="success">
            {exception.assignedReviewer ?? state.settings.profile.name}
          </Badge>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card className="overflow-hidden">
            <CardHeader className="items-center">
              <div>
                <CardTitle>Trade comparison</CardTitle>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Internal book of record vs broker confirmation ·{" "}
                  {exception.match.discrepancies.length} field
                  {exception.match.discrepancies.length === 1 ? "" : "s"} outside
                  tolerance
                </p>
              </div>
              <button
                onClick={() => setShowAllFields((value) => !value)}
                className="text-[10px] font-medium text-accent-300 transition hover:text-accent-200"
              >
                {showAllFields ? "Show discrepant fields" : "Show all fields"}
              </button>
            </CardHeader>
            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead>
                  <tr className="border-b border-white/[0.05] bg-white/[0.012] text-[9px] uppercase tracking-[0.12em] text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Field</th>
                    <th className="px-4 py-2.5 font-semibold">Internal / expected</th>
                    <th className="px-4 py-2.5 font-semibold">Broker confirmed</th>
                    <th className="px-4 py-2.5 font-semibold">Difference</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleFields.map((field) => (
                    <tr
                      key={field.field}
                      className={cn(
                        "border-b border-white/[0.035]",
                        field.status === "mismatch" && "bg-critical-500/[0.04]",
                        field.status === "missing" && "bg-caution-500/[0.03]",
                      )}
                    >
                      <td className="px-5 py-3 text-[11px] font-medium text-slate-300">
                        {field.field}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-slate-300">
                        {field.internal}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-3 font-mono text-[11px] tabular-nums",
                          field.status === "match"
                            ? "text-slate-300"
                            : "text-critical-300",
                        )}
                      >
                        {field.broker}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] tabular-nums text-slate-500">
                        {field.difference ?? "—"}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <FieldStatusBadge status={field.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {exception.match.discrepancies.length === 0 ? (
              <div className="border-t border-white/[0.05] px-5 py-3 text-[10px] text-positive-400">
                <CheckCircle2 className="mr-1 inline h-3 w-3" />
                All fields now reconcile after the recorded correction. The
                historical discrepancy remains in the audit log.
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] px-5 py-3 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="h-3 w-3 text-slate-600" /> Source:{" "}
                {confirmation.document.fileName} ({confirmation.document.format},{" "}
                {confirmation.document.extractionConfidence}% extraction
                confidence)
              </span>
              <span className="font-mono text-[9px] text-slate-600">
                {confirmation.confirmationRef}
              </span>
            </div>
          </Card>

          <Card>
            <CardHeader className="items-center">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[#a78bfa]/25 bg-[#a78bfa]/10 text-[#a78bfa]">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div>
                  <CardTitle>AI discrepancy explanation</CardTitle>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    Generated from the deterministic match result — not a record
                    modification
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-[9px]">
                Explainable AI
              </Badge>
            </CardHeader>
            <CardContent>
              <p className="text-[12px] font-medium text-slate-100">
                {explanation.headline}
              </p>
              <div className="mt-2.5 space-y-2">
                {explanation.paragraphs.map((paragraph, index) => (
                  <p
                    key={index}
                    className="text-[11px] leading-relaxed text-slate-400"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <BrainCircuit className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
                <p className="text-[9px] leading-relaxed text-slate-500">
                  {explanation.confidenceNote} Recommendations are advisory.
                  Reviewer authorization is required before any financial record
                  is changed.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recommended actions</CardTitle>
              <Badge variant="accent" className="text-[9px]">
                Context aware
              </Badge>
            </CardHeader>
            <div className="px-5 py-4">
              <div className="space-y-2.5">
                {RECOMMENDED_ACTIONS[exception.category].map((action, index) => (
                  <div key={action} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] font-mono text-[8px] text-slate-500">
                      {index + 1}
                    </span>
                    <p className="text-[11px] leading-relaxed text-slate-400">
                      {action}
                    </p>
                  </div>
                ))}
              </div>
              {!isResolved ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-white/[0.05] pt-4">
                  <Button
                    variant="outline"
                    size="md"
                    onClick={() => setMode("verify")}
                  >
                    <MailCheck className="h-3.5 w-3.5" /> Request verification
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => setMode("assign")}
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Assign reviewer
                  </Button>
                  <Button
                    variant="ghost"
                    size="md"
                    className="text-critical-400 hover:text-critical-300"
                    onClick={() => setMode("escalate")}
                  >
                    <AlertOctagon className="h-3.5 w-3.5" /> Escalate
                  </Button>
                </div>
              ) : null}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Risk assessment</CardTitle>
              <RiskBadge level={exception.riskLevel} />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-slate-600">
                    Risk score
                  </p>
                  <p className="mt-0.5 text-3xl font-semibold tabular-nums text-white">
                    {exception.riskScore}
                    <span className="ml-1 text-xs font-normal text-slate-600">
                      / 100
                    </span>
                  </p>
                </div>
                <PriorityBadge priority={exception.priority} />
              </div>
              <div className="relative">
                <div className="flex h-2 overflow-hidden rounded-full">
                  {["low", "medium", "high", "critical"].map((level) => (
                    <div
                      key={level}
                      className={cn(
                        "h-full flex-1",
                        level === "low"
                          ? "bg-positive-500/50"
                          : level === "medium"
                            ? "bg-caution-500/50"
                            : level === "high"
                              ? "bg-critical-500/40"
                              : "bg-critical-500/70",
                      )}
                    />
                  ))}
                </div>
                <span
                  className="absolute -top-1 h-4 w-0.5 rounded bg-white shadow-[0_0_6px_rgba(255,255,255,0.7)]"
                  style={{
                    left: `calc(${Math.min(100, exception.riskScore)}% - 1px)`,
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <p className="flex items-center gap-1 text-[9px] text-slate-600">
                    <Wallet className="h-3 w-3" /> Exposure
                  </p>
                  <p className="mt-1 font-mono text-[12px] tabular-nums text-slate-200">
                    {formatUsdCompact(exception.exposureUsd)}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <p className="flex items-center gap-1 text-[9px] text-slate-600">
                    <CalendarClock className="h-3 w-3" /> Settlement
                  </p>
                  <p className="mt-1 text-[12px] text-slate-200">
                    {formatShortDate(exception.settlementDeadline)}
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <p className="text-[9px] uppercase tracking-wider text-slate-600">
                  Settlement urgency
                </p>
                <p
                  className={cn(
                    "mt-0.5 text-[11px] font-medium",
                    days <= 1 ? "text-critical-400" : days <= 3 ? "text-caution-400" : "text-slate-300",
                  )}
                >
                  {urgency}
                </p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-wider text-slate-600">
                  Prioritization reason
                </p>
                <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                  {RISK_COPY[exception.riskLevel].rationale} Category:{" "}
                  {exception.category}.{" "}
                  {exception.assignedReviewer
                    ? `Assigned to ${exception.assignedReviewer}.`
                    : "No reviewer assigned yet."}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-md border border-white/[0.05] bg-white/[0.02] px-2.5 py-2">
                <Clock4 className="h-3 w-3 text-slate-600" />
                <span className="text-[9px] text-slate-500">
                  Created {timeAgo(exception.createdAt)} · updated{" "}
                  {timeAgo(exception.updatedAt)}
                </span>
              </div>
            </CardContent>
          </Card>

          {!isResolved ? (
            <Card>
              <CardHeader>
                <CardTitle>Authorized resolution</CardTitle>
                <ShieldAlert className="h-3.5 w-3.5 text-slate-500" />
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-[10px] leading-relaxed text-slate-500">
                  Corrective actions require human authorization. The acting
                  reviewer is stamped on the audit entry along with previous and
                  new values.
                </p>
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  onClick={() => setMode("correct")}
                  disabled={
                    exception.match.discrepancies.every(
                      (field) => field.status !== "mismatch",
                    ) && exception.match.missingFields.length === 0
                  }
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Approve verified correction
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  className="w-full"
                  onClick={() => setMode("resolve")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark resolved
                </Button>
                <p className="text-[9px] leading-relaxed text-slate-600">
                  {state.settings.workflow.requireDualApproval
                    ? "Dual authorization is enabled in workflow settings; the confirmation step records the second-reviewer check."
                    : "Single-reviewer authorization is enabled in workflow settings."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Resolution record</CardTitle>
                <CheckCircle2 className="h-3.5 w-3.5 text-positive-400" />
              </CardHeader>
              <CardContent className="space-y-2 text-[10px] text-slate-400">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Resolved by</span>
                  <span className="text-slate-200">
                    {exception.assignedReviewer ?? state.settings.profile.name}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Resolved at</span>
                  <span className="text-slate-200">
                    {exception.resolvedAt
                      ? formatDate(exception.resolvedAt)
                      : "—"}
                  </span>
                </div>
                <p className="border-t border-white/[0.05] pt-2 leading-relaxed">
                  {exception.resolution}
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Trade snapshot</CardTitle>
              <Link
                to={`/trades/${trade.id}`}
                className="text-[10px] text-accent-300 transition hover:text-accent-200"
              >
                Open
              </Link>
            </CardHeader>
            <div className="divide-y divide-white/[0.035]">
              {[
                { label: "Trade ID", value: trade.tradeId, mono: true },
                {
                  label: "Instrument",
                  value: `${trade.instrument.name} (${trade.instrument.ticker})`,
                },
                { label: "Counterparty", value: trade.counterparty },
                {
                  label: "Quantity",
                  value: trade.quantity.toLocaleString(),
                  mono: true,
                },
                {
                  label: "Price",
                  value: formatMoney(trade.price, trade.currency, {
                    decimals: 4,
                  }),
                  mono: true,
                },
                { label: "Settlement", value: formatDate(trade.settlementDate) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-4 px-4 py-2.5"
                >
                  <span className="text-[9px] text-slate-600">{item.label}</span>
                  <span
                    className={cn(
                      "text-right text-[10px] text-slate-300",
                      item.mono && "font-mono tabular-nums",
                    )}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent audit events</CardTitle>
              <Link
                to="/audit"
                className="text-[10px] text-accent-300 transition hover:text-accent-200"
              >
                View all
              </Link>
            </CardHeader>
            <div className="divide-y divide-white/[0.035]">
              {tradeAudit.length === 0 ? (
                <p className="px-4 py-6 text-center text-[10px] text-slate-600">
                  No audit events recorded for this trade yet.
                </p>
              ) : (
                tradeAudit.map((event) => (
                  <div key={event.id} className="px-4 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-medium text-slate-300">
                        {event.eventType}
                      </p>
                      <span className="font-mono text-[8px] text-slate-600">
                        {event.id}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[9px] leading-relaxed text-slate-500">
                      {event.description}
                    </p>
                    <p className="mt-1 text-[8px] text-slate-600">
                      {event.actor} · {formatDateTime(event.timestamp)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <div className="flex items-center gap-2 px-1 text-[9px] text-slate-600">
            <Mail className="h-3 w-3" />
            Broker contact routed via operations mailbox.
          </div>
        </div>
      </div>

      {mode ? (
        <ActionDialog
          key={mode}
          mode={mode}
          exception={exception}
          dualApproval={state.settings.workflow.requireDualApproval}
          reviewers={[
            state.settings.profile.name,
            "Priya Nair",
            "Daniel Cho",
            "Amaka Obi",
            "Lucas Meyer",
            "Sofia Alvarez",
          ]}
          onClose={() => setMode(null)}
          onSubmit={handleAction}
        />
      ) : null}
    </div>
  );
}

function ActionDialog({
  mode,
  exception,
  dualApproval,
  reviewers,
  onClose,
  onSubmit,
}: {
  mode: ActionMode;
  exception: ExceptionView;
  dualApproval: boolean;
  reviewers: string[];
  onClose: () => void;
  onSubmit: (values: ActionFormValues) => void;
}) {
  const copy = ACTION_COPY[mode];
  const schema = useMemo<z.ZodType<ActionFormValues>>(() => {
    if (mode === "assign") {
      return z.object({
        reviewer: z.string().min(1, "Select a reviewer."),
        note: z.string().optional(),
        confirm: z.boolean().optional(),
      }) as z.ZodType<ActionFormValues>;
    }
    if (mode === "correct" || mode === "resolve") {
      return z.object({
        note: z
          .string()
          .trim()
          .min(10, "Provide at least 10 characters of resolution evidence."),
        reviewer: z.string().optional(),
        confirm: z
          .boolean()
          .refine((value) => value === true, {
            message:
              dualApproval
                ? "Confirm that the second-reviewer check has been completed."
                : "You must authorize this action.",
          }),
      }) as z.ZodType<ActionFormValues>;
    }
    return z.object({
      note: z
        .string()
        .trim()
        .min(8, "Provide at least 8 characters of context."),
      reviewer: z.string().optional(),
      confirm: z.boolean().optional(),
    }) as z.ZodType<ActionFormValues>;
  }, [dualApproval, mode]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ActionFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      reviewer: exception.assignedReviewer ?? "",
      note: "",
      confirm: false,
    },
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={copy.title}
      description={`${exception.id} · ${exception.internalTrade.tradeId} · ${exception.category}`}
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={copy.variant}
            size="md"
            loading={isSubmitting}
            onClick={handleSubmit(onSubmit)}
          >
            {copy.submit}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={handleSubmit(onSubmit)}
        noValidate
      >
        <p className="text-[11px] leading-relaxed text-slate-400">
          {copy.description}
        </p>

        {mode === "assign" ? (
          <div>
            <Label htmlFor="reviewer">Assign to reviewer</Label>
            <Select id="reviewer" {...register("reviewer")}>
              <option value="">Select a reviewer…</option>
              {reviewers.map((reviewer) => (
                <option key={reviewer} value={reviewer}>
                  {reviewer}
                </option>
              ))}
            </Select>
            <FieldError message={errors.reviewer?.message} />
          </div>
        ) : (
          <div>
            <Label htmlFor="note">
              {mode === "correct"
                ? "Correction evidence and rationale"
                : mode === "resolve"
                  ? "Resolution evidence"
                  : "Reason / instruction"}
            </Label>
            <Textarea
              id="note"
              placeholder={
                mode === "verify"
                  ? "e.g. Requesting reissued confirmation for settlement date variance."
                  : mode === "escalate"
                    ? "e.g. Settlement cut-off in 4 hours; insufficient time for broker response."
                    : mode === "correct"
                      ? "e.g. Broker verified executed price against trade blotter. Market data supports correction."
                      : "e.g. Broker reissued confirmation with corrected settlement terms; no record change required."
              }
              {...register("note")}
            />
            <FieldError message={errors.note?.message} />
          </div>
        )}

        {mode === "correct" || mode === "resolve" ? (
          <div className="rounded-lg border border-caution-500/20 bg-caution-500/[0.04] p-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                {...register("confirm")}
                className="mt-0.5 h-3.5 w-3.5 rounded border-white/20 bg-ink-950 accent-accent-500"
              />
              <span className="text-[10px] leading-relaxed text-slate-300">
                {dualApproval
                  ? "I confirm the second-reviewer check has been completed and authorize this action under the dual-approval policy."
                  : "I authorize this action under my user role. I understand it will be written to the append-only audit trail."}
              </span>
            </label>
            <FieldError message={errors.confirm?.message} />
          </div>
        ) : null}

        <div className="flex items-start gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
          <p className="text-[9px] leading-relaxed text-slate-500">
            Acting as an authorized operations reviewer. The system records the
            actor, timestamp, previous state and new state. AI cannot approve or
            execute this action.
          </p>
        </div>
      </form>
    </Dialog>
  );
}
