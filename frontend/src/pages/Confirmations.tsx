import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRight,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock4,
  Download,
  FileText,
  History,
  Search,
  ShieldCheck,
  Stamp,
} from "lucide-react";
import type { ConfirmationStatus, ConfirmationView } from "@/types";
import { useApp } from "@/store/AppStore";
import { getConfirmationViews } from "@/lib/selectors";
import {
  cn,
  formatDate,
  formatDateTime,
  formatMoney,
  formatShortDate,
  formatUsdCompact,
  toUsd,
} from "@/lib/utils";
import { PageHeader } from "@/components/common/PageHeader";
import { Button, buttonStyles } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import {
  ConfidencePill,
  ConfirmationStatusBadge,
} from "@/components/common/badges";

const STEPS: { status: ConfirmationStatus; label: string }[] = [
  { status: "pending_approval", label: "Pending approval" },
  { status: "approved", label: "Approved" },
  { status: "generated", label: "Generated" },
];

export function ConfirmationsPage() {
  const { state, actions } = useApp();
  const { toast } = useToast();
  const currentRole = state.currentUser?.role;
  const canApprove =
    currentRole === "admin" || currentRole === "ops_manager";
  const canGenerate =
    canApprove || currentRole === "analyst";

  const confirmations = useMemo(() => getConfirmationViews(state), [state]);
  const [tab, setTab] = useState<"all" | ConfirmationStatus>("all");
  const [query, setQuery] = useState("");
  const [counterparty, setCounterparty] = useState("all");
  const [preview, setPreview] = useState<ConfirmationView | null>(null);
  const [history, setHistory] = useState<ConfirmationView | null>(null);
  const [approving, setApproving] = useState<ConfirmationView | null>(null);
  const [approvalChecked, setApprovalChecked] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");

  const counterparties = useMemo(
    () =>
      [...new Set(confirmations.map((item) => item.trade.counterparty))].sort(),
    [confirmations],
  );

  const counts = useMemo(
    () => ({
      all: confirmations.length,
      pending_approval: confirmations.filter(
        (item) => item.status === "pending_approval",
      ).length,
      approved: confirmations.filter((item) => item.status === "approved").length,
      generated: confirmations.filter((item) => item.status === "generated").length,
    }),
    [confirmations],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return confirmations.filter((item) => {
      if (tab !== "all" && item.status !== tab) return false;
      if (counterparty !== "all" && item.trade.counterparty !== counterparty)
        return false;
      if (!q) return true;
      return [
        item.trade.tradeId,
        item.trade.counterparty,
        item.trade.instrument.name,
        item.trade.instrument.ticker,
        item.confirmation?.confirmationRef ?? item.confirmationReference ?? "",
        item.approvedBy ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [confirmations, counterparty, query, tab]);

  const openApproval = (confirmation: ConfirmationView) => {
    setApproving(confirmation);
    setApprovalChecked(false);
    setApprovalNote("");
  };

  const confirmApproval = async () => {
    if (!approving || !approvalChecked) return;
    try {
      await actions.approveConfirmation(
        approving.id,
        approvalNote.trim() || undefined,
      );
      toast({
        title: "Confirmation approved",
        description: `${approving.trade.tradeId} is approved and ready for generation.`,
        type: "success",
      });
      setApproving(null);
    } catch (error) {
      toast({
        title: "Approval failed",
        description:
          error instanceof Error
            ? error.message
            : "The server rejected the approval.",
        type: "error",
      });
    }
  };

  const generate = async (confirmation: ConfirmationView) => {
    try {
      await actions.generateConfirmation(confirmation.id);
      toast({
        title: "Confirmation generated",
        description: `Advice for ${confirmation.trade.tradeId} is ready for counterparty dispatch.`,
        type: "success",
      });
    } catch (error) {
      toast({
        title: "Generation failed",
        description:
          error instanceof Error
            ? error.message
            : "The server rejected the generation request.",
        type: "error",
      });
    }
  };

  const downloadAdvice = (confirmation: ConfirmationView) => {
    const lines = confirmation.content
      ? [
          confirmation.content,
          "",
          `Approved by: ${confirmation.approvedBy ?? "—"}`,
          `Approved at: ${confirmation.approvedAt ? formatDateTime(confirmation.approvedAt) : "—"}`,
          `Generated at: ${confirmation.generatedAt ? formatDateTime(confirmation.generatedAt) : "—"}`,
        ]
      : [
          "TRADESYNC AI — CONFIRMATION ADVICE",
          "==================================",
          `Reference: ${confirmation.confirmationReference ?? confirmation.trade.tradeId}`,
          `Status: ${confirmation.status.replace("_", " ").toUpperCase()}`,
          "",
          `Counterparty: ${confirmation.trade.counterparty}`,
          `Instrument: ${confirmation.trade.instrument.name} (${confirmation.trade.instrument.ticker})`,
          `ISIN: ${confirmation.trade.instrument.isin}`,
          `Side: ${confirmation.trade.transactionType}`,
          `Quantity: ${confirmation.trade.quantity.toLocaleString()}`,
          `Price: ${formatMoney(confirmation.trade.price, confirmation.trade.currency, { decimals: 4 })}`,
          `Trade date: ${formatDate(confirmation.trade.tradeDate)}`,
          `Settlement: ${formatDate(confirmation.trade.settlementDate)}`,
          `Currency: ${confirmation.trade.currency}`,
          `Notional (USD): ${formatUsdCompact(toUsd(confirmation.trade.quantity * confirmation.trade.price, confirmation.trade.currency))}`,
          "",
          `Approved by: ${confirmation.approvedBy ?? "—"}`,
          `Approved at: ${confirmation.approvedAt ? formatDateTime(confirmation.approvedAt) : "—"}`,
          `Generated at: ${confirmation.generatedAt ? formatDateTime(confirmation.generatedAt) : "—"}`,
        ];
    const blob = new Blob([lines.join("\r\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${confirmation.confirmationReference ?? `confirmation-${confirmation.trade.tradeId}`}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast({
      title: "Advice downloaded",
      description: `${confirmation.trade.tradeId} confirmation downloaded as text.`,
      type: "success",
    });
  };

  const columns = useMemo<ColumnDef<ConfirmationView>[]>(
    () => [
      {
        id: "trade",
        header: "Trade",
        accessorFn: (row) => row.trade.tradeId,
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[11px] font-medium text-slate-200">
              {row.original.trade.tradeId}
            </p>
            <p className="mt-0.5 font-mono text-[9px] text-slate-600">
              {row.original.confirmation?.confirmationRef ??
                row.original.confirmationReference ??
                "Pending reference"}
            </p>
          </div>
        ),
      },
      {
        id: "counterparty",
        header: "Counterparty / instrument",
        accessorFn: (row) => row.trade.counterparty,
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">
              {row.original.trade.counterparty}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {row.original.trade.instrument.name} ·{" "}
              {row.original.trade.instrument.ticker}
            </p>
          </div>
        ),
      },
      {
        id: "value",
        header: "Notional",
        accessorFn: (row) =>
          toUsd(row.trade.quantity * row.trade.price, row.trade.currency),
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[11px] tabular-nums text-slate-200">
              {formatUsdCompact(
                toUsd(
                  row.original.trade.quantity * row.original.trade.price,
                  row.original.trade.currency,
                ),
              )}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {row.original.trade.quantity.toLocaleString()} units
            </p>
          </div>
        ),
      },
      {
        id: "confidence",
        header: "Match",
        accessorFn: (row) => row.match?.confidence ?? -1,
        cell: ({ row }) => (
          <ConfidencePill
            value={row.original.match?.confidence ?? null}
            size="sm"
          />
        ),
      },
      {
        id: "settlement",
        header: "Settlement",
        accessorFn: (row) => row.trade.settlementDate,
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">
              {formatShortDate(row.original.trade.settlementDate)}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {row.original.trade.currency}
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Workflow",
        accessorFn: (row) => row.status,
        cell: ({ row }) => (
          <ConfirmationStatusBadge status={row.original.status} />
        ),
      },
      {
        id: "approval",
        header: "Approval",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.approvedBy ? (
            <div>
              <p className="text-[10px] text-slate-300">
                {row.original.approvedBy}
              </p>
              <p className="mt-0.5 text-[9px] text-slate-600">
                {row.original.approvedAt
                  ? formatShortDate(row.original.approvedAt)
                  : ""}
              </p>
            </div>
          ) : (
            <span className="text-[10px] italic text-slate-600">
              Awaiting reviewer
            </span>
          ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5">
            {row.original.status === "pending_approval" ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={!canApprove}
                title={
                  canApprove
                    ? "Approve confirmation"
                    : "Operations manager or administrator required"
                }
                onClick={(event) => {
                  event.stopPropagation();
                  openApproval(row.original);
                }}
              >
                <CheckCheck className="h-3 w-3" /> Approve
              </Button>
            ) : null}
            {row.original.status === "approved" ? (
              <Button
                variant="primary"
                size="sm"
                disabled={!canGenerate}
                title={
                  canGenerate
                    ? "Generate advice"
                    : "Reviewer role required"
                }
                onClick={(event) => {
                  event.stopPropagation();
                  void generate(row.original);
                }}
              >
                <Stamp className="h-3 w-3" /> Generate
              </Button>
            ) : null}
            {row.original.status === "generated" ? (
              <Button
                variant="outline"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  setPreview(row.original);
                }}
              >
                <FileText className="h-3 w-3" /> Preview
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-slate-500"
              aria-label="Confirmation history"
              onClick={(event) => {
                event.stopPropagation();
                setHistory(row.original);
              }}
            >
              <History className="h-3.5 w-3.5" />
            </Button>
            <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
          </div>
        ),
      },
    ],
    [canApprove, canGenerate],
  );

  return (
    <div>
      <PageHeader
        eyebrow="Confirmation workflow"
        title="Confirmations"
        description="Review reconciled trades, approve matched terms and generate counterparty confirmation advice. Status transitions are explicit and audited."
        actions={
          <>
            <Link to="/trades" className={buttonStyles("secondary", "md")}>
              <ArrowRight className="h-3.5 w-3.5 rotate-180" /> Trade matching
            </Link>
            <Badge variant="accent" className="h-9 px-3">
              <ShieldCheck className="h-3.5 w-3.5" /> Reviewer controlled
            </Badge>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 items-stretch gap-3 md:grid-cols-3">
        {STEPS.map((step, index) => {
          const count = counts[step.status];
          const tone =
            step.status === "pending_approval"
              ? "border-caution-500/20 bg-caution-500/[0.04] text-caution-400"
              : step.status === "approved"
                ? "border-accent-500/20 bg-accent-500/[0.04] text-accent-300"
                : "border-positive-500/20 bg-positive-500/[0.04] text-positive-400";
          return (
            <div
              key={step.status}
              className={cn(
                "relative flex items-center gap-3 rounded-xl border bg-ink-900/60 px-4 py-3.5",
                tone,
              )}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-current/20 bg-white/[0.03] text-xs font-semibold">
                {step.status === "generated" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : step.status === "approved" ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <Clock4 className="h-4 w-4" />
                )}
              </span>
              <div>
                <p className="text-[10px] text-slate-500">{step.label}</p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums text-white">
                  {count}
                </p>
              </div>
              {index < STEPS.length - 1 ? (
                <ArrowRight className="absolute -right-3 top-1/2 z-10 hidden h-3.5 w-3.5 -translate-y-1/2 text-slate-700 md:block" />
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "all", label: "All matched", count: counts.all },
            {
              value: "pending_approval",
              label: "Pending approval",
              count: counts.pending_approval,
            },
            { value: "approved", label: "Approved", count: counts.approved },
            { value: "generated", label: "Generated", count: counts.generated },
          ]}
        />
      </div>

      <div className="mb-3 grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.06] bg-ink-900/50 p-3 sm:grid-cols-2">
        <div className="relative">
          <Label htmlFor="confirmation-search">Search</Label>
          <Search className="pointer-events-none absolute bottom-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
          <Input
            id="confirmation-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Trade ID, counterparty, instrument…"
            className="pl-9"
          />
        </div>
        <div>
          <Label htmlFor="confirmation-counterparty">Counterparty</Label>
          <Select
            id="confirmation-counterparty"
            value={counterparty}
            onChange={(event) => setCounterparty(event.target.value)}
          >
            <option value="all">All counterparties</option>
            {counterparties.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
        <DataTable
          columns={columns}
          data={filtered}
          pageSize={10}
          initialSort={[{ id: "settlement", desc: false }]}
          onRowClick={(row) => setPreview(row)}
          getRowId={(row) => row.id}
          emptyMessage="No matched confirmations in this stage."
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
        <p>
          Workflow: Matched → Pending approval → Approved → Confirmation
          generated.
        </p>
        <Link
          to="/audit"
          className="inline-flex items-center gap-1 text-accent-300 transition hover:text-accent-200"
        >
          Review approval history <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <Dialog
        open={preview !== null}
        onClose={() => setPreview(null)}
        title="Confirmation advice"
        description={
          preview
            ? `${preview.trade.tradeId} · ${preview.trade.counterparty}`
            : undefined
        }
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="md" onClick={() => setPreview(null)}>
              Close
            </Button>
            {preview ? (
              <>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setHistory(preview)}
                >
                  <History className="h-3.5 w-3.5" /> History
                </Button>
                {preview.status === "pending_approval" ? (
                  <Button
                    variant="primary"
                    size="md"
                    disabled={!canApprove}
                    onClick={() => {
                      const item = preview;
                      setPreview(null);
                      openApproval(item);
                    }}
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Approve
                  </Button>
                ) : preview.status === "approved" ? (
                  <Button
                    variant="primary"
                    size="md"
                    disabled={!canGenerate}
                    onClick={() => {
                      void generate(preview);
                      setPreview(null);
                    }}
                  >
                    <Stamp className="h-3.5 w-3.5" /> Generate advice
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => downloadAdvice(preview)}
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                )}
              </>
            ) : null}
          </>
        }
      >
        {preview ? <ConfirmationDocument confirmation={preview} /> : null}
      </Dialog>

      <Dialog
        open={approving !== null}
        onClose={() => setApproving(null)}
        title="Approve matched confirmation"
        description={
          approving
            ? `${approving.trade.tradeId} · ${approving.trade.counterparty}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" size="md" onClick={() => setApproving(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={!approvalChecked}
              onClick={() => void confirmApproval()}
            >
              <CheckCheck className="h-3.5 w-3.5" /> Approve confirmation
            </Button>
          </>
        }
      >
        {approving ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <div>
                  <p className="text-slate-600">Instrument</p>
                  <p className="mt-0.5 text-slate-300">
                    {approving.trade.instrument.name}
                  </p>
                </div>
                <div>
                  <p className="text-slate-600">Quantity / price</p>
                  <p className="mt-0.5 font-mono text-slate-300">
                    {approving.trade.quantity.toLocaleString()} @{" "}
                    {formatMoney(approving.trade.price, approving.trade.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-600">Match confidence</p>
                  <p className="mt-0.5 text-positive-400">
                    {approving.match
                      ? `${approving.match.confidence}% · ${
                          approving.match.fields.filter(
                            (field) => field.status === "match",
                          ).length
                        }/${approving.match.fields.length} fields aligned`
                      : "No match result linked"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-600">Settlement</p>
                  <p className="mt-0.5 text-slate-300">
                    {formatDate(approving.trade.settlementDate)}
                  </p>
                </div>
              </div>
            </div>
            <div>
              <Label htmlFor="approval-note">Reviewer note (optional)</Label>
              <textarea
                id="approval-note"
                value={approvalNote}
                onChange={(event) => setApprovalNote(event.target.value)}
                placeholder="e.g. Terms verified against broker confirmation and order record."
                className="min-h-20 w-full rounded-lg border border-white/[0.08] bg-ink-950/70 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-accent-500/50 focus:ring-2 focus:ring-accent-500/15"
              />
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-caution-500/20 bg-caution-500/[0.04] p-3">
              <input
                type="checkbox"
                checked={approvalChecked}
                onChange={(event) => setApprovalChecked(event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-white/20 bg-ink-950 accent-accent-500"
              />
              <span className="text-[10px] leading-relaxed text-slate-300">
                I have reviewed the matched terms and authorize this confirmation
                for generation. This approval is recorded under{" "}
                {state.settings.profile.name}.

              </span>
            </label>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={history !== null}
        onClose={() => setHistory(null)}
        title="Confirmation history"
        description={
          history ? `${history.trade.tradeId} · audit trail` : undefined
        }
        size="md"
      >
        {history ? (
          <div className="space-y-0">
            {history.history.map((entry, index) => (
              <div key={`${entry.status}-${entry.at}`} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded-full border",
                      entry.status === "generated"
                        ? "border-positive-500/30 bg-positive-500/10 text-positive-400"
                        : entry.status === "approved"
                          ? "border-accent-500/30 bg-accent-500/10 text-accent-300"
                          : "border-caution-500/30 bg-caution-500/10 text-caution-400",
                    )}
                  >
                    {entry.status === "generated" ? (
                      <FileText className="h-3 w-3" />
                    ) : entry.status === "approved" ? (
                      <ShieldCheck className="h-3 w-3" />
                    ) : (
                      <Clock4 className="h-3 w-3" />
                    )}
                  </span>
                  {index < history.history.length - 1 ? (
                    <span className="h-8 w-px bg-white/[0.07]" />
                  ) : null}
                </div>
                <div className="pb-4">
                  <p className="text-[11px] font-medium capitalize text-slate-200">
                    {entry.status.replace("_", " ")}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                    {formatDateTime(entry.at)} · {entry.by}
                  </p>
                  {entry.note ? (
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
                      {entry.note}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function ConfirmationDocument({ confirmation }: { confirmation: ConfirmationView }) {
  const statusLabel =
    confirmation.status === "generated"
      ? "CONFIRMATION GENERATED"
      : confirmation.status === "approved"
        ? "APPROVED"
        : "PENDING APPROVAL";
  const statusColor =
    confirmation.status === "generated"
      ? "text-positive-600 border-positive-600/40"
      : confirmation.status === "approved"
        ? "text-cyan-700 border-cyan-700/40"
        : "text-amber-600 border-amber-600/40";
  return (
    <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#faf9f5] text-slate-800 shadow-inner">
      <div className="flex items-start justify-between border-b border-slate-300/80 px-6 py-5">
        <div>
          <p className="text-[8px] font-semibold uppercase tracking-[0.24em] text-slate-500">
            TradeSync AI · Post-trade operations
          </p>
          <p className="mt-1 text-sm font-semibold tracking-tight text-slate-900">
            Confirmation advice
          </p>
          <p className="mt-0.5 font-mono text-[9px] text-slate-500">
            {confirmation.confirmationReference ??
              `CONF-${confirmation.trade.tradeId}`}
            {confirmation.confirmation?.confirmationRef
              ? ` · broker ${confirmation.confirmation.confirmationRef}`
              : ""}
          </p>
        </div>
        <div
          className={cn(
            "rounded border px-2 py-1 text-[8px] font-semibold uppercase tracking-wider",
            statusColor,
          )}
        >
          {statusLabel}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 border-b border-slate-300/80 px-6 py-4 text-[10px]">
        <div>
          <p className="text-[7px] uppercase tracking-wider text-slate-500">
            To
          </p>
          <p className="mt-1 font-semibold text-slate-800">
            {confirmation.trade.counterparty}
          </p>
          <p className="mt-0.5 text-slate-500">Confirmations desk</p>
        </div>
        <div className="text-right">
          <p className="text-[7px] uppercase tracking-wider text-slate-500">
            Settlement date
          </p>
          <p className="mt-1 font-semibold text-slate-800">
            {formatDate(confirmation.trade.settlementDate)}
          </p>
          <p className="mt-0.5 text-slate-500">
            {confirmation.trade.currency} settlement
          </p>
        </div>
      </div>

      <div className="px-6 py-4">
        <p className="text-[10px] leading-relaxed text-slate-600">
          We confirm the following transaction executed with your desk. Please
          review the economic terms below and notify operations immediately of
          any discrepancy.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-[10px] sm:grid-cols-3">
          {[
            ["Trade reference", confirmation.trade.tradeId],
            ["Instrument", confirmation.trade.instrument.name],
            ["Identifier", confirmation.trade.instrument.isin],
            ["Transaction", confirmation.trade.transactionType],
            ["Quantity", confirmation.trade.quantity.toLocaleString()],
            [
              "Price",
              formatMoney(confirmation.trade.price, confirmation.trade.currency, {
                decimals: 4,
              }),
            ],
            ["Trade date", formatDate(confirmation.trade.tradeDate)],
            ["Settlement", formatDate(confirmation.trade.settlementDate)],
            ["Currency", confirmation.trade.currency],
            [
              "Notional (USD)",
              formatUsdCompact(
                toUsd(
                  confirmation.trade.quantity * confirmation.trade.price,
                  confirmation.trade.currency,
                ),
              ),
            ],
            [
              "Match confidence",
              confirmation.match ? `${confirmation.match.confidence}%` : "—",
            ],
            ["Trade desk", confirmation.trade.desk],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-[7px] uppercase tracking-wider text-slate-500">
                {label}
              </p>
              <p className="mt-0.5 font-mono text-[9px] font-medium text-slate-800">
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {confirmation.content ? (
        <div className="border-t border-slate-300/80 px-6 py-4">
          <p className="text-[7px] uppercase tracking-wider text-slate-500">
            Generated confirmation content
          </p>
          <pre className="mt-2 whitespace-pre-wrap font-mono text-[9px] leading-relaxed text-slate-700">
            {confirmation.content}
          </pre>
        </div>
      ) : null}

      <div className="flex items-end justify-between border-t border-slate-300/80 px-6 py-4">
        <div>
          <p className="text-[7px] uppercase tracking-wider text-slate-500">
            Authorized by
          </p>
          <p className="mt-1 text-[10px] font-medium text-slate-800">
            {confirmation.approvedBy ?? "Pending reviewer authorization"}
          </p>
          <p className="mt-0.5 text-[8px] text-slate-500">
            {confirmation.approvedAt
              ? formatDateTime(confirmation.approvedAt)
              : "—"}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[7px] uppercase tracking-wider text-slate-500">
            Generated
          </p>
          <p className="mt-1 text-[10px] font-medium text-slate-800">
            {confirmation.generatedAt
              ? formatDateTime(confirmation.generatedAt)
              : "Not generated"}
          </p>
          <p className="mt-0.5 text-[8px] text-slate-500">
            Server-generated confirmation
          </p>
        </div>
      </div>
      <div className="border-t border-slate-300/80 bg-slate-200/40 px-6 py-2 text-center text-[7px] text-slate-500">
        TradeSync AI confirmation advice · Generated from the internal book of
        record.
      </div>
    </div>
  );
}
