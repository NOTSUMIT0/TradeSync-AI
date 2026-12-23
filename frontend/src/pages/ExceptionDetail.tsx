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
  ShieldAlert,
  Sparkles,
  UserPlus,
  Wallet,
} from "lucide-react";
import type { ExceptionView, UserRead } from "@/types";
import { useApp } from "@/store/AppStore";
import { getExceptionById } from "@/lib/selectors";
import { RECOMMENDED_ACTIONS } from "@/lib/matching";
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
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import {
  ExceptionStatusBadge,
  PriorityBadge,
  RiskBadge,
} from "@/components/common/badges";
import { MatchDiffViewer } from "@/components/common/MatchDiffViewer";

type ActionMode = "assign" | "approve" | "correct" | "resolve";

interface ActionFormValues {
  reviewer?: string;
  note: string;
  confirm?: boolean;
}

const ACTION_COPY: Record<
  ActionMode,
  {
    title: string;
    description: string;
    submit: string;
    variant: "primary" | "danger" | "outline" | "secondary";
  }
> = {
  assign: {
    title: "Assign exception reviewer",
    description:
      "Assign this exception to an active operations reviewer. Assignment is recorded with the acting user and timestamp.",
    submit: "Assign reviewer",
    variant: "primary",
  },
  approve: {
    title: "Approve exception",
    description:
      "Record four-eyes approval for this exception. An approved exception may then be resolved or corrected by a manager or administrator.",
    submit: "Approve exception",
    variant: "secondary",
  },
  correct: {
    title: "Apply verified correction",
    description:
      "Apply the extracted broker values to the internal trade record and close the exception. Previous and new values are preserved in the audit trail. The exception must already be approved by a different approver when dual approval is enabled.",
    submit: "Apply correction & resolve",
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

const ROLE_LABELS: Record<string, string> = {
  admin: "admin",
  ops_manager: "ops manager",
  analyst: "analyst",
  viewer: "viewer",
};

function isReviewerRole(role: string | undefined): boolean {
  return role === "admin" || role === "ops_manager" || role === "analyst";
}

function isApproverRole(role: string | undefined): boolean {
  return role === "admin" || role === "ops_manager";
}

function tradeLabel(exception: ExceptionView): string {
  return (
    exception.internalTrade?.tradeId ??
    exception.tradeReference ??
    exception.extractedRecord?.tradeReference ??
    "Unmatched confirmation"
  );
}

function counterpartyLabel(exception: ExceptionView): string {
  return (
    exception.internalTrade?.counterparty ??
    exception.counterpartyName ??
    exception.extractedRecord?.counterpartyName ??
    "Unidentified counterparty"
  );
}

function instrumentLabel(exception: ExceptionView): string {
  if (exception.internalTrade) return exception.internalTrade.instrument.name;
  const record = exception.extractedRecord;
  if (!record) return "No linked internal trade";
  return (
    [record.instrumentName, record.instrumentTicker].filter(Boolean).join(" · ") ||
    "No linked internal trade"
  );
}

export function ExceptionDetailPage() {
  const { exceptionId } = useParams<{ exceptionId: string }>();
  const { state, actions } = useApp();
  const { toast } = useToast();
  const [mode, setMode] = useState<ActionMode | null>(null);
  const [generatingExplanation, setGeneratingExplanation] = useState(false);

  const exception = useMemo(
    () => (exceptionId ? getExceptionById(state, exceptionId) : undefined),
    [exceptionId, state],
  );

  const reviewerUsers = useMemo(
    () =>
      state.users
        .filter((user) => user.is_active && isReviewerRole(user.role))
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [state.users],
  );

  if (!exception) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <p className="text-sm font-medium text-slate-200">Exception not found</p>
          <p className="mt-1 text-xs text-slate-500">
            This exception is not present in the current workspace.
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
  const extracted = exception.extractedRecord;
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
  const isApproved = exception.approvalStatus === "approved";
  const currentRole = state.currentUser?.role;
  const canReview = isReviewerRole(currentRole);
  const canApprove = isApproverRole(currentRole);
  const aiExplanation = exception.explanation;
  const recommendedActions =
    aiExplanation && aiExplanation.recommended_next_steps.length > 0
      ? aiExplanation.recommended_next_steps
      : RECOMMENDED_ACTIONS[exception.category];
  const dualApproval = state.settings.workflow.requireDualApproval;
  const correctionBlockedByDualApproval =
    dualApproval &&
    isApproved &&
    exception.approvedById !== null &&
    exception.approvedById === state.currentUser?.id;
  const canCorrect = Boolean(
    !isResolved &&
      isApproved &&
      canApprove &&
      trade &&
      !correctionBlockedByDualApproval,
  );

  const tradeAudit = state.auditLogs
    .filter(
      (event) =>
        event.entityId === exception.id ||
        (trade && event.tradeUuid === trade.id) ||
        (trade &&
          (event.tradeId === trade.tradeId ||
            event.description.includes(trade.tradeId))) ||
        event.description.includes(exception.id),
    )
    .slice(0, 6);

  const handleAction = async (values: ActionFormValues) => {
    if (!mode) return;
    try {
      switch (mode) {
        case "assign":
          await actions.assignException(
            exception.id,
            values.reviewer ?? "",
            values.note,
          );
          toast({
            title: "Reviewer assigned",
            description: `${exception.id} was assigned and moved into review.`,
            type: "success",
          });
          break;
        case "approve":
          await actions.approveException(exception.id, values.note);
          toast({
            title: "Exception approved",
            description:
              "Approval was recorded. A different approver must apply a correction when dual approval is enabled.",
            type: "success",
          });
          break;
        case "correct":
          await actions.resolveException(exception.id, {
            apply_correction: true,
            resolution_note: values.note,
            resolution_action: "Correction applied from extracted confirmation",
          });
          toast({
            title: "Correction applied",
            description:
              "Extracted broker values were applied to the internal trade and the exception was resolved.",
            type: "success",
          });
          break;
        case "resolve":
          await actions.resolveException(exception.id, {
            apply_correction: false,
            resolution_note: values.note,
            resolution_action: "Resolved without trade modification",
          });
          toast({
            title: "Exception resolved",
            description: `${exception.id} has been closed without changing the trade record.`,
            type: "success",
          });
          break;
      }
      setMode(null);
    } catch (error) {
      toast({
        title: "Action failed",
        description:
          error instanceof Error
            ? error.message
            : "The server rejected the requested action.",
        type: "error",
      });
    }
  };

  const handleGenerateExplanation = async () => {
    setGeneratingExplanation(true);
    try {
      const generated = await actions.generateExplanation(exception.id);
      toast({
        title:
          generated.source === "gemini"
            ? "AI explanation generated"
            : "Fallback explanation generated",
        description:
          generated.source === "gemini"
            ? `Gemini (${generated.model ?? "model"}) produced a grounded explanation.`
            : generated.error ??
              "Gemini is unavailable; the deterministic fallback was generated.",
        type: generated.source === "gemini" ? "success" : "warning",
      });
    } catch (error) {
      toast({
        title: "Explanation failed",
        description:
          error instanceof Error
            ? error.message
            : "Unable to generate an explanation.",
        type: "error",
      });
    } finally {
      setGeneratingExplanation(false);
    }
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
        description={`${exception.category} on ${tradeLabel(exception)} · ${instrumentLabel(exception)} · ${counterpartyLabel(exception)}`}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <ExceptionStatusBadge status={exception.status} />
            <PriorityBadge priority={exception.priority} />
            <RiskBadge level={exception.riskLevel} />
            <Badge variant="outline" className="font-mono text-[9px]">
              Risk {exception.riskScore}/100
            </Badge>
            <Badge variant={isApproved ? "success" : "warning"}>
              {isApproved ? "Approved" : "Approval pending"}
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
            {trade ? (
              <Link
                to={`/trades/${trade.id}`}
                className={buttonStyles("primary", "md")}
              >
                Open trade <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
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
            {exception.resolvedByName ?? exception.assignedReviewer ?? "Reviewer"}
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
              <Badge variant="outline" className="font-mono text-[9px]">
                git diff
              </Badge>
            </CardHeader>
            <div className="p-4">
              <MatchDiffViewer
                fields={exception.match.fields}
                defaultDifferencesOnly={exception.match.discrepancies.length > 0}
              />
            </div>
            {isResolved && exception.match.discrepancies.length === 0 ? (
              <div className="border-t border-white/[0.05] px-5 py-3 text-[10px] text-positive-400">
                <CheckCircle2 className="mr-1 inline h-3 w-3" />
                All fields reconcile in the stored match result. The original
                discrepancy remains in the audit log.
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.05] px-5 py-3 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="h-3 w-3 text-slate-600" /> Source:{" "}
                {confirmation?.document.fileName ??
                  extracted?.document?.file_name ??
                  "Uploaded confirmation"}{" "}
                {confirmation
                  ? `(${confirmation.document.format}, ${confirmation.document.extractionConfidence}% extraction confidence)`
                  : extracted
                    ? `(${extracted.document?.format ?? "document"}, ${Math.round(extracted.confidence)}% extraction confidence)`
                    : ""}
              </span>
              <span className="font-mono text-[9px] text-slate-600">
                {confirmation?.confirmationRef ?? extracted?.tradeReference ?? exception.id}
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
                  <CardTitle>Discrepancy explanation</CardTitle>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    Grounded in the deterministic match result — never a record
                    modification
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    aiExplanation?.source === "gemini"
                      ? "accent"
                      : aiExplanation
                        ? "warning"
                        : "outline"
                  }
                  className="text-[9px]"
                >
                  {aiExplanation?.source === "gemini"
                    ? `Gemini · ${aiExplanation.model ?? "model"}`
                    : aiExplanation
                      ? "Deterministic fallback"
                      : "Explainable AI"}
                </Badge>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={generatingExplanation}
                  disabled={!canReview || generatingExplanation}
                  title={
                    canReview
                      ? "Generate a Gemini-backed explanation stored on this exception"
                      : "Reviewer role required"
                  }
                  onClick={() => void handleGenerateExplanation()}
                >
                  <Sparkles className="h-3 w-3" />
                  {aiExplanation ? "Regenerate AI explanation" : "Generate AI explanation"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {aiExplanation ? (
                <>
                  <p className="text-[12px] font-medium text-slate-100">
                    {aiExplanation.headline}
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                    {aiExplanation.summary}
                  </p>
                  {aiExplanation.discrepancy_explanations.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {aiExplanation.discrepancy_explanations.map((entry, index) => (
                        <div
                          key={`${entry.field}-${index}`}
                          className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                        >
                          <p className="font-mono text-[9px] uppercase tracking-wide text-accent-300">
                            {entry.field}
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                            {entry.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                    <BrainCircuit className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
                    <p className="text-[9px] leading-relaxed text-slate-500">
                      {aiExplanation.confidence_note} Recommendations are
                      advisory. Reviewer authorization is required before any
                      financial record is changed.
                    </p>
                  </div>
                  {aiExplanation.error ? (
                    <p className="mt-2 text-[9px] leading-relaxed text-caution-400">
                      {aiExplanation.error}
                    </p>
                  ) : null}
                  {exception.explanationGeneratedAt ? (
                    <p className="mt-2 font-mono text-[9px] text-slate-600">
                      Generated {formatDateTime(exception.explanationGeneratedAt)}
                    </p>
                  ) : null}
                </>
              ) : (
                <>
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
                      Reviewer authorization is required before any financial
                      record is changed.
                    </p>
                  </div>
                  <p className="mt-2 text-[9px] leading-relaxed text-slate-600">
                    Generate an AI explanation to store a Gemini-assisted
                    narrative with recommended next steps on this exception.
                  </p>
                </>
              )}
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
                {recommendedActions.map((action, index) => (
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
                    variant="secondary"
                    size="md"
                    onClick={() => setMode("assign")}
                    disabled={!canReview}
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Assign reviewer
                  </Button>
                  {!isApproved ? (
                    <Button
                      variant="outline"
                      size="md"
                      onClick={() => setMode("approve")}
                      disabled={!canApprove}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" /> Approve exception
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-positive-500/20 bg-positive-500/[0.05] px-2.5 py-1.5 text-[10px] text-positive-400">
                      <CheckCircle2 className="h-3 w-3" /> Four-eyes approved
                    </span>
                  )}
                </div>
              ) : null}
              {!canReview && !isResolved ? (
                <p className="mt-3 text-[9px] leading-relaxed text-slate-600">
                  Your current role is read-only. An analyst, operations manager
                  or administrator can assign and resolve exceptions.
                </p>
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
                    days <= 1
                      ? "text-critical-400"
                      : days <= 3
                        ? "text-caution-400"
                        : "text-slate-300",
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
                  {exception.riskReason
                    ? `${exception.riskReason} `
                    : `${RISK_COPY[exception.riskLevel].rationale} `}
                  Category: {exception.category}.{" "}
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
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">
                      Approval status
                    </span>
                    <Badge variant={isApproved ? "success" : "warning"}>
                      {isApproved ? "Approved" : "Pending"}
                    </Badge>
                  </div>
                  {exception.approvedByName ? (
                    <p className="mt-1.5 text-[9px] leading-relaxed text-slate-500">
                      Approved by {exception.approvedByName}
                      {exception.approvedAt
                        ? ` · ${formatDateTime(exception.approvedAt)}`
                        : ""}
                      {exception.approvalNote
                        ? ` · ${exception.approvalNote}`
                        : ""}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[9px] leading-relaxed text-slate-500">
                      An operations manager or administrator must approve before
                      a correction can be applied.
                    </p>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="md"
                  className="w-full"
                  onClick={() => setMode("approve")}
                  disabled={!canApprove || isApproved}
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {isApproved ? "Exception already approved" : "Approve exception"}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  className="w-full"
                  onClick={() => setMode("correct")}
                  disabled={!canCorrect}
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Apply verified correction
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  className="w-full"
                  onClick={() => setMode("resolve")}
                  disabled={!canReview}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark resolved
                </Button>
                <p className="text-[9px] leading-relaxed text-slate-600">
                  {!canReview
                    ? "Your role has read-only access to exceptions."
                    : !canApprove
                      ? "Analysts can assign and resolve exceptions. Approval and trade corrections require an operations manager or administrator."
                      : !isApproved
                        ? "Approve the exception first. When dual approval is enabled, a different approver must apply the correction."
                        : !trade
                          ? "This exception has no linked internal trade, so extracted values cannot be applied automatically."
                          : correctionBlockedByDualApproval
                            ? "Dual approval is enabled: you approved this exception, so another approver must apply the correction."
                            : dualApproval
                              ? "Dual approval is enabled. Applying the correction will be recorded against your approver identity."
                              : "Single approver authorization is enabled in server settings."}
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
                    {exception.resolvedByName ??
                      exception.assignedReviewer ??
                      "Reviewer"}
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
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Action</span>
                  <span className="text-right text-slate-200">
                    {exception.resolutionAction ?? "—"}
                  </span>
                </div>
                <p className="border-t border-white/[0.05] pt-2 leading-relaxed">
                  {exception.resolution ?? "No resolution note recorded."}
                </p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>
                {trade ? "Trade snapshot" : "Extracted confirmation"}
              </CardTitle>
              {trade ? (
                <Link
                  to={`/trades/${trade.id}`}
                  className="text-[10px] text-accent-300 transition hover:text-accent-200"
                >
                  Open
                </Link>
              ) : (
                <Badge variant="warning">Unmatched</Badge>
              )}
            </CardHeader>
            {trade ? (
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
            ) : extracted ? (
              <div className="divide-y divide-white/[0.035]">
                {[
                  {
                    label: "Trade reference",
                    value: extracted.tradeReference || "Not extracted",
                    mono: true,
                  },
                  {
                    label: "Instrument",
                    value: extracted.instrumentName || "Not extracted",
                  },
                  {
                    label: "Counterparty",
                    value: extracted.counterpartyName || "Not extracted",
                  },
                  {
                    label: "Quantity",
                    value:
                      extracted.quantity === null
                        ? "Not extracted"
                        : extracted.quantity.toLocaleString(),
                    mono: true,
                  },
                  {
                    label: "Price",
                    value:
                      extracted.price === null
                        ? "Not extracted"
                        : formatMoney(extracted.price, extracted.currency || "USD", {
                            decimals: 4,
                          }),
                    mono: true,
                  },
                  {
                    label: "Settlement",
                    value: extracted.settlementDate
                      ? formatDate(extracted.settlementDate)
                      : "Not extracted",
                  },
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
            ) : (
              <p className="px-4 py-6 text-center text-[10px] text-slate-600">
                No trade or extracted record snapshot is available.
              </p>
            )}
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
                  No audit events recorded for this exception yet.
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
        </div>
      </div>

      {mode ? (
        <ActionDialog
          key={mode}
          mode={mode}
          exception={exception}
          dualApproval={dualApproval}
          reviewers={reviewerUsers}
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
  reviewers: UserRead[];
  onClose: () => void;
  onSubmit: (values: ActionFormValues) => Promise<void>;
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
    return z.object({
      note: z
        .string()
        .trim()
        .min(8, "Provide at least 8 characters of context."),
      reviewer: z.string().optional(),
      confirm: z
        .boolean()
        .refine((value) => value === true, {
          message:
            dualApproval && mode === "correct"
              ? "Confirm that the authorization requirements have been met."
              : "You must authorize this action.",
        }),
    }) as z.ZodType<ActionFormValues>;
  }, [dualApproval, mode]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ActionFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      reviewer: exception.assignedToId ?? "",
      note: "",
      confirm: false,
    },
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={copy.title}
      description={`${exception.id} · ${tradeLabel(exception)} · ${exception.category}`}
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
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        <p className="text-[11px] leading-relaxed text-slate-400">
          {copy.description}
        </p>

        {mode === "assign" ? (
          <>
            <div>
              <Label htmlFor="reviewer">Assign to reviewer</Label>
              <Select id="reviewer" {...register("reviewer")}>
                <option value="">Select a reviewer…</option>
                {reviewers.map((reviewer) => (
                  <option key={reviewer.id} value={reviewer.id}>
                    {reviewer.full_name} ·{" "}
                    {ROLE_LABELS[reviewer.role] ?? reviewer.role}
                  </option>
                ))}
              </Select>
              <FieldError message={errors.reviewer?.message} />
              {reviewers.length === 0 ? (
                <p className="mt-1.5 text-[10px] text-slate-500">
                  No active reviewer accounts are available to assign.
                </p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="assign-note">Assignment note (optional)</Label>
              <Textarea
                id="assign-note"
                placeholder="e.g. Settlement cut-off is tomorrow; please prioritise this review."
                {...register("note")}
              />
            </div>
          </>
        ) : (
          <div>
            <Label htmlFor="note">
              {mode === "correct"
                ? "Correction evidence and rationale"
                : mode === "approve"
                  ? "Approval rationale"
                  : "Resolution evidence"}
            </Label>
            <Textarea
              id="note"
              placeholder={
                mode === "approve"
                  ? "e.g. Evidence reviewed; correction to the internal trade is authorized."
                  : mode === "correct"
                    ? "e.g. Broker verified executed price against trade blotter. Market data supports correction."
                    : "e.g. Broker reissued confirmation with corrected settlement terms; no record change required."
              }
              {...register("note")}
            />
            <FieldError message={errors.note?.message} />
          </div>
        )}

        {mode !== "assign" ? (
          <div className="rounded-lg border border-caution-500/20 bg-caution-500/[0.04] p-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                {...register("confirm")}
                className="mt-0.5 h-3.5 w-3.5 rounded border-white/20 bg-ink-950 accent-accent-500"
              />
              <span className="text-[10px] leading-relaxed text-slate-300">
                {mode === "correct" && dualApproval
                  ? "I confirm the exception was approved by a different authorized approver and authorize applying this correction."
                  : "I authorize this action under my user role. I understand it will be written to the append-only audit trail."}
              </span>
            </label>
            <FieldError message={errors.confirm?.message} />
          </div>
        ) : null}

        <div className="flex items-start gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          <AlertOctagon className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
          <p className="text-[9px] leading-relaxed text-slate-500">
            The API records the acting user, timestamp, previous state and new
            state. AI cannot approve or execute this action.
          </p>
        </div>
      </form>
    </Dialog>
  );
}
