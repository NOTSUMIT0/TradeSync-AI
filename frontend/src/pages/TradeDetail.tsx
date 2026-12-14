import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertOctagon,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  ClipboardCopy,
  FileText,
  GitCompareArrows,
  ScanText,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import { getExceptionViews, getTradeRow } from "@/lib/selectors";
import {
  cn,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatPercent,
  formatUsdCompact,
  toUsd,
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
import { Tabs } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ConfidencePill,
  DirectionBadge,
  FieldStatusBadge,
  FormatBadge,
  MatchStatusBadge,
  RiskBadge,
} from "@/components/common/badges";
import { useToast } from "@/components/ui/toast";

export function TradeDetailPage() {
  const { tradeId } = useParams<{ tradeId: string }>();
  const { state } = useApp();
  const navigate = useNavigate();
  const { toast } = useToast();
  const ready = usePageReady(220);
  const [tab, setTab] = useState<"comparison" | "extraction" | "audit">(
    "comparison",
  );

  const row = useMemo(
    () => (tradeId ? getTradeRow(state, tradeId) : undefined),
    [state, tradeId],
  );
  const exception = useMemo(
    () =>
      row
        ? getExceptionViews(state).find(
            (item) => item.tradeId === row.internalTrade.id,
          )
        : undefined,
    [row, state],
  );

  if (!ready) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-3 w-full max-w-xl" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (!row) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <p className="text-sm font-medium text-slate-200">Trade not found</p>
          <p className="mt-1 text-xs text-slate-500">
            The trade reference may have been reset with the demo dataset.
          </p>
          <Link
            to="/trades"
            className={cn(buttonStyles("secondary", "md"), "mt-4")}
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to trade matching
          </Link>
        </div>
      </div>
    );
  }

  const trade = row.internalTrade;
  const confirmation = row.confirmation;
  const match = row.match;
  const tradeAudit = state.auditLogs.filter(
    (event) =>
      event.tradeId === trade.tradeId || event.description.includes(trade.tradeId),
  );
  const fields = match?.fields ?? [];

  const copyTradeId = async () => {
    try {
      await navigator.clipboard.writeText(trade.tradeId);
      toast({
        title: "Trade ID copied",
        description: trade.tradeId,
        type: "success",
      });
    } catch {
      toast({
        title: "Copy unavailable",
        description: "Clipboard access was blocked by the browser.",
        type: "error",
      });
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
        <Link to="/trades" className="transition hover:text-slate-300">
          Trade Matching
        </Link>
        <ChevronRight className="h-3 w-3 text-slate-700" />
        <span className="font-mono text-slate-400">{trade.tradeId}</span>
      </div>

      <PageHeader
        eyebrow="Trade reconciliation record"
        title={trade.tradeId}
        description={`${trade.instrument.name} · ${trade.counterparty} · ${trade.desk}`}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <MatchStatusBadge status={row.status} />
            <DirectionBadge side={trade.transactionType} />
            {match ? <ConfidencePill value={match.confidence} /> : null}
            {exception ? <RiskBadge level={exception.riskLevel} /> : null}
            <button
              onClick={copyTradeId}
              className="inline-flex items-center gap-1 rounded border border-white/[0.07] bg-white/[0.02] px-2 py-1 text-[10px] text-slate-500 transition hover:text-slate-300"
            >
              <ClipboardCopy className="h-3 w-3" /> Copy ID
            </button>
          </div>
        }
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Button>
            {exception ? (
              <Link
                to={`/exceptions/${exception.id}`}
                className={buttonStyles("primary", "md")}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {exception.status === "resolved" ? "View exception" : "Review exception"}
              </Link>
            ) : row.status === "matched" ? (
              <Link to="/confirmations" className={buttonStyles("primary", "md")}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Confirmation workflow
              </Link>
            ) : (
              <Link to="/documents" className={buttonStyles("primary", "md")}>
                <FileText className="h-3.5 w-3.5" /> Awaiting confirmation
              </Link>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-4">
          <CardHeader className="py-3">
            <CardTitle>Internal book of record</CardTitle>
            <span className="text-[9px] uppercase tracking-wider text-slate-600">
              Source of truth
            </span>
          </CardHeader>
          <div className="divide-y divide-white/[0.035]">
            {[
              { label: "Instrument", value: `${trade.instrument.name} (${trade.instrument.ticker})` },
              { label: "Identifier", value: trade.instrument.isin, mono: true },
              { label: "Counterparty", value: trade.counterparty },
              { label: "Quantity", value: formatNumber(trade.quantity), mono: true },
              { label: "Price", value: formatMoney(trade.price, trade.currency, { decimals: 4 }), mono: true },
              { label: "Trade date", value: formatDate(trade.tradeDate) },
              { label: "Settlement", value: formatDate(trade.settlementDate) },
              { label: "Currency / side", value: `${trade.currency} · ${trade.transactionType}` },
              { label: "Notional", value: formatUsdCompact(toUsd(trade.quantity * trade.price, trade.currency)), mono: true },
              { label: "Trader", value: trade.trader },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-4 px-5 py-2.5"
              >
                <span className="text-[10px] text-slate-500">{item.label}</span>
                <span
                  className={cn(
                    "text-right text-[11px] text-slate-200",
                    item.mono && "font-mono tabular-nums",
                  )}
                >
                  {item.value}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader className="py-3">
            <CardTitle>Match confidence</CardTitle>
            <Sparkles className="h-3.5 w-3.5 text-[#a78bfa]" />
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center py-5">
            <ConfidenceGauge
              value={match?.confidence ?? 0}
              status={row.status}
            />
            <div className="mt-3 text-center">
              <p className="text-[11px] text-slate-400">
                {match
                  ? `${fields.filter((field) => field.status === "match").length} of ${fields.length} fields aligned`
                  : "No broker confirmation received"}
              </p>
              {match ? (
                <p className="mt-1 text-[10px] text-slate-600">
                  {match.discrepancies.length} discrepanc
                  {match.discrepancies.length === 1 ? "y" : "ies"} ·{" "}
                  {match.missingFields.length} missing field
                  {match.missingFields.length === 1 ? "" : "s"}
                </p>
              ) : null}
            </div>
            <div className="mt-4 w-full space-y-2">
              {[
                {
                  label: "Fields compared",
                  value: match ? `${fields.length}` : "—",
                },
                {
                  label: "Exact matches",
                  value: match
                    ? `${fields.filter((field) => field.status === "match").length}`
                    : "—",
                },
                {
                  label: "Financial exposure",
                  value: match ? formatUsdCompact(match.exposureUsd) : "—",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between rounded-md bg-white/[0.025] px-2.5 py-1.5 text-[10px]"
                >
                  <span className="text-slate-500">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
            {exception ? (
              <Link
                to={`/exceptions/${exception.id}`}
                className="mt-3 inline-flex items-center gap-1 text-[10px] font-medium text-critical-400 transition hover:text-critical-300"
              >
                <AlertOctagon className="h-3 w-3" /> Open exception analysis
                <ArrowRight className="h-3 w-3" />
              </Link>
            ) : null}
          </CardContent>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader className="py-3">
            <CardTitle>Broker confirmation</CardTitle>
            {confirmation ? <FormatBadge format={confirmation.document.format} /> : null}
          </CardHeader>
          {confirmation ? (
            <>
              <div className="divide-y divide-white/[0.035]">
                {[
                  { label: "Confirmation ref", value: confirmation.confirmationRef, mono: true },
                  { label: "Counterparty", value: confirmation.counterparty },
                  { label: "Quantity", value: formatNumber(confirmation.quantity), mono: true },
                  { label: "Price", value: formatMoney(confirmation.price, confirmation.currency, { decimals: 4 }), mono: true },
                  { label: "Trade date", value: formatDate(confirmation.tradeDate) },
                  { label: "Settlement", value: formatDate(confirmation.settlementDate) },
                  { label: "Received", value: formatDateTime(confirmation.receivedAt) },
                  { label: "Extraction", value: `${confirmation.document.extractionConfidence}% confidence` },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 px-5 py-2.5"
                  >
                    <span className="text-[10px] text-slate-500">{item.label}</span>
                    <span
                      className={cn(
                        "text-right text-[11px] text-slate-200",
                        item.mono && "font-mono tabular-nums",
                      )}
                    >
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
              <div className="border-t border-white/[0.05] px-5 py-3">
                <p className="flex items-center gap-1.5 text-[10px] text-slate-500">
                  <FileText className="h-3 w-3 text-slate-600" />
                  {confirmation.document.fileName}
                </p>
                <p className="mt-1 text-[9px] text-slate-600">
                  {confirmation.document.sizeKb} KB ·{" "}
                  {confirmation.document.pages} page
                  {confirmation.document.pages === 1 ? "" : "s"}
                </p>
              </div>
            </>
          ) : (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="Awaiting broker confirmation"
              description="No confirmation has been associated with this internal trade yet. Upload a document or manually link an unlinked confirmation."
              action={
                <Link
                  to="/documents"
                  className={buttonStyles("secondary", "sm")}
                >
                  Go to document intake
                </Link>
              }
            />
          )}
        </Card>
      </div>

      <div className="mt-4">
        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: "comparison", label: "Field comparison" },
            { value: "extraction", label: "Extracted data" },
            { value: "audit", label: "Trade audit trail", count: tradeAudit.length },
          ]}
          className="mb-4"
        />
      </div>

      {tab === "comparison" ? (
        <Card className="overflow-hidden">
          <CardHeader className="items-center">
            <div>
              <CardTitle>Field-level reconciliation</CardTitle>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Internal book values compared against the broker confirmation
              </p>
            </div>
            <div className="flex items-center gap-3 text-[9px] text-slate-500">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-positive-400" /> Exact
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-caution-400" /> Tolerance
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-critical-400" /> Mismatch
              </span>
            </div>
          </CardHeader>
          {match ? (
            <div className="scrollbar-thin overflow-x-auto">
              <table className="w-full min-w-[760px] text-left">
                <thead>
                  <tr className="border-b border-white/[0.05] bg-white/[0.012] text-[9px] uppercase tracking-[0.12em] text-slate-600">
                    <th className="px-5 py-2.5 font-semibold">Field</th>
                    <th className="px-4 py-2.5 font-semibold">Internal record</th>
                    <th className="px-4 py-2.5 font-semibold">Broker confirmation</th>
                    <th className="px-4 py-2.5 font-semibold">Difference</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {match.fields.map((field) => (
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
          ) : (
            <EmptyState
              icon={<GitCompareArrows className="h-5 w-5" />}
              title="Comparison unavailable"
              description="A broker confirmation must be associated before field-level reconciliation can run."
            />
          )}
        </Card>
      ) : null}

      {tab === "extraction" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Extracted confirmation fields</CardTitle>
              <span className="text-[9px] uppercase tracking-wider text-slate-600">
                Simulated extraction
              </span>
            </CardHeader>
            {confirmation ? (
              <div className="grid grid-cols-1 gap-px bg-white/[0.04] sm:grid-cols-2">
                {[
                  ["Trade reference", confirmation.tradeId, 99],
                  ["Instrument", confirmation.instrument.name, 96],
                  ["ISIN", confirmation.instrument.isin, 94],
                  ["Counterparty", confirmation.counterparty, 93],
                  ["Quantity", formatNumber(confirmation.quantity), confirmation.quantity ? 95 : 0],
                  ["Price", formatMoney(confirmation.price, confirmation.currency, { decimals: 4 }), 97],
                  ["Trade date", formatDate(confirmation.tradeDate), 98],
                  ["Settlement date", formatDate(confirmation.settlementDate), 96],
                  ["Currency", confirmation.currency, 99],
                  ["Transaction type", confirmation.transactionType, 99],
                ].map(([label, value, confidence]) => (
                  <div key={String(label)} className="bg-ink-900 px-5 py-3">
                    <p className="text-[9px] uppercase tracking-wider text-slate-600">
                      {label}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="font-mono text-[11px] text-slate-200">
                        {value || "Not extracted"}
                      </p>
                      {Number(confidence) > 0 ? (
                        <span
                          className={cn(
                            "font-mono text-[9px]",
                            Number(confidence) >= 90
                              ? "text-positive-400"
                              : "text-caution-400",
                          )}
                        >
                          {confidence}%
                        </span>
                      ) : (
                        <span className="font-mono text-[9px] text-critical-400">
                          missing
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<ScanText className="h-5 w-5" />}
                title="No extracted data"
                description="Upload or link a broker confirmation to view extraction output."
              />
            )}
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Processing pipeline</CardTitle>
            </CardHeader>
            <div className="space-y-0 px-5 py-4">
              {[
                "Document received",
                "Document classified",
                "OCR / text extraction",
                "Trade fields identified",
                "Validation completed",
                "Matching initiated",
              ].map((step, index) => (
                <div key={step} className="flex gap-3">
                  <div className="flex flex-col items-center">
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded-full border text-[9px]",
                        confirmation
                          ? "border-positive-500/30 bg-positive-500/10 text-positive-400"
                          : "border-white/10 bg-white/[0.03] text-slate-600",
                      )}
                    >
                      {confirmation ? <CheckCircle2 className="h-3 w-3" /> : index + 1}
                    </span>
                    {index < 5 ? (
                      <span
                        className={cn(
                          "h-6 w-px",
                          confirmation ? "bg-positive-500/20" : "bg-white/[0.06]",
                        )}
                      />
                    ) : null}
                  </div>
                  <div className="pb-3">
                    <p
                      className={cn(
                        "text-[11px]",
                        confirmation ? "text-slate-300" : "text-slate-500",
                      )}
                    >
                      {step}
                    </p>
                    <p className="mt-0.5 text-[9px] text-slate-600">
                      {confirmation
                        ? index === 5
                          ? "Comparison generated"
                          : "Completed"
                        : "Pending confirmation"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "audit" ? (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Events associated with this trade</CardTitle>
            <Link
              to="/audit"
              className="inline-flex items-center gap-1 text-[10px] text-accent-300 transition hover:text-accent-200"
            >
              Full audit trail <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          {tradeAudit.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-5 w-5" />}
              title="No events recorded"
              description="Audit entries will appear once this trade is processed or reviewed."
            />
          ) : (
            <div className="divide-y divide-white/[0.04]">
              {tradeAudit.slice(0, 12).map((event) => (
                <div key={event.id} className="flex flex-wrap gap-3 px-5 py-3">
                  <div className="w-28 shrink-0">
                    <p className="font-mono text-[9px] text-slate-600">
                      {event.id}
                    </p>
                    <p className="mt-0.5 text-[9px] text-slate-500">
                      {formatDateTime(event.timestamp)}
                    </p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] text-slate-200">
                      {event.eventType}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {event.description}
                    </p>
                    <p className="mt-1 text-[9px] text-slate-600">
                      {event.actor} · {event.actorType}
                      {event.newStatus ? ` · ${event.newStatus}` : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}

function ConfidenceGauge({
  value,
  status,
}: {
  value: number;
  status: string;
}) {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, value)) / 100) * circumference;
  const color =
    status === "pending"
      ? "#475569"
      : value >= 95
        ? "#34d399"
        : value >= 80
          ? "#fbbf24"
          : "#fb7185";
  return (
    <div className="relative flex h-32 w-32 items-center justify-center">
      <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.05)"
          strokeWidth="8"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={status === "pending" ? circumference : offset}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold tabular-nums text-white">
          {status === "pending" ? "—" : formatPercent(value, 0)}
        </span>
        <span className="text-[8px] uppercase tracking-[0.16em] text-slate-500">
          Confidence
        </span>
      </div>
    </div>
  );
}
