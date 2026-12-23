import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRight,
  ChevronRight,
  Clock4,
  Download,
  FileSearch,
  FilterX,
  GitCompareArrows,
  Link2,
  Search,
  Unlink,
} from "lucide-react";
import type { BrokerConfirmation, InternalTrade } from "@/types";
import { useApp } from "@/store/AppStore";
import {
  getTradeRows,
  getUnmatchedConfirmations,
  getUnmatchedExtractedRecords,
  type TradeRow,
} from "@/lib/selectors";
import {
  addDays,
  cn,
  downloadCsv,
  formatDate,
  formatMoney,
  formatShortDate,
  formatUsdCompact,
  startOfDay,
  toUsd,
} from "@/lib/utils";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/input";
import { Button, buttonStyles } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import {
  ConfidencePill,
  DirectionBadge,
  MatchStatusBadge,
} from "@/components/common/badges";
import { Badge } from "@/components/ui/badge";
import { MatchDiffViewer } from "@/components/common/MatchDiffViewer";

type StatusFilter = "all" | "matched" | "exception" | "review" | "pending";
type DateFilter = "all" | "today" | "3d" | "7d";

const DATE_FILTERS: { value: DateFilter; label: string }[] = [
  { value: "all", label: "All trade dates" },
  { value: "today", label: "Today" },
  { value: "3d", label: "Last 3 days" },
  { value: "7d", label: "Last 7 days" },
];

export function TradeMatchingPage() {
  const { state, actions } = useApp();
  const navigate = useNavigate();
  const { toast } = useToast();
  const role = state.currentUser?.role;
  const canMatch = role === "admin" || role === "ops_manager" || role === "analyst";

  const allRows = useMemo(() => getTradeRows(state), [state]);
  const unmatched = useMemo(() => getUnmatchedExtractedRecords(state), [state]);
  const unmatchedConfirmations = useMemo(
    () => getUnmatchedConfirmations(state),
    [state],
  );
  const pendingTrades = useMemo(
    () =>
      allRows.filter((row) => row.status === "pending").map((row) => row.internalTrade),
    [allRows],
  );

  const [tab, setTab] = useState<"reconciliation" | "manual">("reconciliation");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [instrument, setInstrument] = useState("all");
  const [counterparty, setCounterparty] = useState("all");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [linkTargetId, setLinkTargetId] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState("");
  const [linking, setLinking] = useState(false);
  const [diffTarget, setDiffTarget] = useState<TradeRow | null>(null);

  const linkTarget = useMemo(
    () => unmatched.find((item) => item.id === linkTargetId) ?? null,
    [linkTargetId, unmatched],
  );

  const instruments = useMemo(
    () =>
      [...new Set(allRows.map((row) => row.internalTrade.instrument.name))].sort(),
    [allRows],
  );
  const counterparties = useMemo(
    () =>
      [...new Set(allRows.map((row) => row.internalTrade.counterparty))].sort(),
    [allRows],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = startOfDay(new Date());
    return allRows.filter((row) => {
      if (status !== "all" && row.status !== status) return false;
      if (
        instrument !== "all" &&
        row.internalTrade.instrument.name !== instrument
      ) {
        return false;
      }
      if (
        counterparty !== "all" &&
        row.internalTrade.counterparty !== counterparty
      ) {
        return false;
      }
      if (dateFilter !== "all") {
        const days = dateFilter === "today" ? 0 : dateFilter === "3d" ? 3 : 7;
        const threshold = addDays(now, -days);
        if (startOfDay(new Date(row.internalTrade.tradeDate)) < threshold) {
          return false;
        }
      }
      if (!q) return true;
      return [
        row.internalTrade.tradeId,
        row.internalTrade.instrument.name,
        row.internalTrade.instrument.ticker,
        row.internalTrade.counterparty,
        row.confirmation?.confirmationRef ?? "",
        row.internalTrade.desk,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [allRows, counterparty, dateFilter, instrument, query, status]);

  const stats = useMemo(() => {
    const matched = allRows.filter((row) => row.status === "matched").length;
    const exceptions = allRows.filter((row) => row.status === "exception").length;
    const pending = allRows.filter((row) => row.status === "pending").length;
    const confidences = allRows
      .map((row) => row.confidence)
      .filter((value): value is number => value !== null);
    return {
      matched,
      exceptions,
      pending,
      averageConfidence:
        confidences.length === 0
          ? 0
          : confidences.reduce((total, value) => total + value, 0) /
            confidences.length,
    };
  }, [allRows]);

  const filtersActive =
    query !== "" ||
    status !== "all" ||
    instrument !== "all" ||
    counterparty !== "all" ||
    dateFilter !== "all";

  const clearFilters = () => {
    setQuery("");
    setStatus("all");
    setInstrument("all");
    setCounterparty("all");
    setDateFilter("all");
  };

  const columns = useMemo<ColumnDef<TradeRow>[]>(
    () => [
      {
        id: "trade",
        header: "Trade",
        accessorFn: (row) => row.internalTrade.tradeId,
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[11px] font-medium text-slate-200">
              {row.original.internalTrade.tradeId}
            </p>
            <p className="mt-0.5 font-mono text-[9px] text-slate-600">
              {row.original.confirmation?.confirmationRef ?? "No confirmation"}
            </p>
          </div>
        ),
      },
      {
        id: "instrument",
        header: "Instrument",
        accessorFn: (row) => row.internalTrade.instrument.name,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <DirectionBadge side={row.original.internalTrade.transactionType} />
            <div className="min-w-0">
              <p className="truncate text-[11px] text-slate-200">
                {row.original.internalTrade.instrument.name}
              </p>
              <p className="text-[9px] text-slate-600">
                {row.original.internalTrade.instrument.ticker} ·{" "}
                {row.original.internalTrade.instrument.assetClass}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "counterparty",
        header: "Counterparty",
        accessorFn: (row) => row.internalTrade.counterparty,
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">
              {row.original.internalTrade.counterparty}
            </p>
            <p className="text-[9px] text-slate-600">
              {row.original.internalTrade.desk}
            </p>
          </div>
        ),
      },
      {
        id: "value",
        header: "Value (USD)",
        accessorFn: (row) => row.valueUsd,
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[11px] tabular-nums text-slate-200">
              {formatUsdCompact(row.original.valueUsd)}
            </p>
            <p className="font-mono text-[9px] tabular-nums text-slate-600">
              {formatMoney(
                row.original.internalTrade.price,
                row.original.internalTrade.currency,
                { decimals: 2 },
              )}
            </p>
          </div>
        ),
      },
      {
        id: "priceComparison",
        header: "Price · int / broker",
        enableSorting: false,
        cell: ({ row }) => {
          const priceField = row.original.match?.fields.find(
            (field) => field.field === "Price",
          );
          const mismatch =
            priceField?.status === "mismatch" || priceField?.status === "missing";
          return (
            <div>
              <p className="font-mono text-[10px] tabular-nums text-slate-300">
                {priceField?.internal ??
                  formatMoney(
                    row.original.internalTrade.price,
                    row.original.internalTrade.currency,
                    { decimals: 2 },
                  )}
              </p>
              <p
                className={cn(
                  "mt-0.5 font-mono text-[10px] tabular-nums",
                  mismatch ? "text-critical-400" : "text-slate-600",
                )}
              >
                {priceField?.broker ?? "Awaiting confirmation"}
              </p>
            </div>
          );
        },
      },
      {
        id: "settlement",
        header: "Settlement",
        accessorFn: (row) => row.internalTrade.settlementDate,
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">
              {formatShortDate(row.original.internalTrade.settlementDate)}
            </p>
            <p className="text-[9px] text-slate-600">
              {row.original.internalTrade.currency} ·{" "}
              {row.original.internalTrade.tradeDate ===
              row.original.internalTrade.settlementDate
                ? "T+0"
                : "T+2"}
            </p>
          </div>
        ),
      },
      {
        id: "confidence",
        header: "Confidence",
        accessorFn: (row) => row.confidence ?? -1,
        cell: ({ row }) => (
          <ConfidencePill value={row.original.confidence} size="sm" />
        ),
      },
      {
        id: "status",
        header: "Status",
        accessorFn: (row) => row.status,
        cell: ({ row }) => <MatchStatusBadge status={row.original.status} />,
      },
      {
        id: "diff",
        header: "Diff",
        enableSorting: false,
        cell: ({ row }) => {
          const fieldCount = row.original.match?.fields.length ?? 0;
          return (
            <Button
              variant="ghost"
              size="sm"
              disabled={fieldCount === 0}
              title={
                fieldCount === 0
                  ? "No match result available"
                  : "Open git-style discrepancy diff"
              }
              onClick={(event) => {
                event.stopPropagation();
                setDiffTarget(row.original);
              }}
            >
              <GitCompareArrows className="h-3 w-3" /> View diff
            </Button>
          );
        },
      },
      {
        id: "open",
        header: "",
        enableSorting: false,
        cell: () => (
          <ChevronRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-slate-300" />
        ),
      },
    ],
    [],
  );

  const exportCsv = () => {
    downloadCsv(
      "tradesync-trade-matching.csv",
      [
        "Trade ID",
        "Confirmation",
        "Instrument",
        "Counterparty",
        "Status",
        "Confidence",
        "Internal Price",
        "Broker Price",
        "Settlement Date",
        "Value USD",
      ],
      filtered.map((row) => [
        row.internalTrade.tradeId,
        row.confirmation?.confirmationRef ?? "",
        row.internalTrade.instrument.name,
        row.internalTrade.counterparty,
        row.status,
        row.confidence ?? "",
        row.internalTrade.price,
        row.confirmation?.price ?? "",
        formatDate(row.internalTrade.settlementDate),
        Math.round(row.valueUsd),
      ]),
    );
    toast({
      title: "Export ready",
      description: `${filtered.length} trade records exported to CSV.`,
      type: "success",
    });
  };

  const handleManualMatch = async () => {
    if (!linkTarget) return;
    setLinking(true);
    try {
      const result = await actions.manualMatch(
        linkTarget.id,
        selectedTradeId || null,
      );
      const trade = state.trades.find((item) => item.id === selectedTradeId);
      setLinkTargetId(null);
      setSelectedTradeId("");
      toast({
        title:
          result.status === "matched"
            ? "Match completed"
            : "Match completed with exceptions",
        description: selectedTradeId
          ? `${linkTarget.tradeReference || "The extracted record"} was matched against ${trade?.trade_reference ?? "the selected trade"}.`
          : "The backend re-ran deterministic matching for the extracted record.",
        type: result.status === "matched" ? "success" : "warning",
      });
    } catch (error) {
      toast({
        title: "Unable to run matching",
        description:
          error instanceof Error
            ? error.message
            : "The backend rejected the matching request.",
        type: "error",
      });
    } finally {
      setLinking(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Reconciliation workspace"
        title="Trade matching"
        description="Compare internal trade records against broker confirmations, inspect field-level results and run manual matching for extracted records."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
            <Link to="/documents" className={buttonStyles("primary", "md")}>
              <FileSearch className="h-3.5 w-3.5" /> Ingest document
            </Link>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Auto-matched", value: stats.matched, tone: "text-positive-400" },
          { label: "Exceptions", value: stats.exceptions, tone: "text-critical-400" },
          { label: "Awaiting confirmation", value: stats.pending, tone: "text-caution-400" },
          {
            label: "Avg. confidence",
            value: `${stats.averageConfidence.toFixed(1)}%`,
            tone: "text-accent-300",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-white/[0.06] bg-ink-900/50 px-4 py-3"
          >
            <p className="text-[10px] text-slate-500">{item.label}</p>
            <p className={cn("mt-1 text-lg font-semibold tabular-nums", item.tone)}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            {
              value: "reconciliation",
              label: "Reconciliation",
              count: allRows.length,
            },
            {
              value: "manual",
              label: "Manual matching",
              count: unmatched.length + unmatchedConfirmations.length,
            },
          ]}
        />
        {tab === "reconciliation" ? (
          <p className="text-[10px] text-slate-500">
            <span className="text-slate-300">{filtered.length}</span> of{" "}
            {allRows.length} trades shown
          </p>
        ) : (
          <p className="text-[10px] text-slate-500">
            {unmatched.length} extracted records without a match result ·{" "}
            {unmatchedConfirmations.length} confirmations unmatched by the backend ·{" "}
            {pendingTrades.length} trades awaiting confirmation
          </p>
        )}
      </div>

      {tab === "reconciliation" ? (
        <>
          <div className="mb-3 grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.06] bg-ink-900/50 p-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Label htmlFor="trade-search">Search</Label>
              <Search className="pointer-events-none absolute bottom-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
              <Input
                id="trade-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Trade ID, counterparty…"
                className="pl-9"
              />
            </div>
            <div>
              <Label htmlFor="trade-status">Status</Label>
              <Select
                id="trade-status"
                value={status}
                onChange={(event) => setStatus(event.target.value as StatusFilter)}
              >
                <option value="all">All statuses</option>
                <option value="matched">Matched</option>
                <option value="exception">Exception</option>
                <option value="review">Review</option>
                <option value="pending">Awaiting confirmation</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="trade-instrument">Instrument</Label>
              <Select
                id="trade-instrument"
                value={instrument}
                onChange={(event) => setInstrument(event.target.value)}
              >
                <option value="all">All instruments</option>
                {instruments.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="trade-counterparty">Counterparty</Label>
              <Select
                id="trade-counterparty"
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
            <div>
              <Label htmlFor="trade-date">Trade date</Label>
              <Select
                id="trade-date"
                value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value as DateFilter)}
              >
                {DATE_FILTERS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </div>
            {filtersActive ? (
              <div className="flex items-end">
                <Button variant="ghost" size="md" className="w-full" onClick={clearFilters}>
                  <FilterX className="h-3.5 w-3.5" /> Clear filters
                </Button>
              </div>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
            <DataTable
              columns={columns}
              data={filtered}
              pageSize={10}
              initialSort={[{ id: "settlement", desc: false }]}
              onRowClick={(row) => navigate(`/trades/${row.internalTrade.id}`)}
              getRowId={(row) => row.internalTrade.id}
              rowClassName={(row) =>
                row.status === "exception"
                  ? "bg-critical-500/[0.025] hover:bg-critical-500/[0.05]"
                  : undefined
              }
              emptyMessage="No trades match the current search and filters."
            />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <section className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2">
                <Unlink className="h-3.5 w-3.5 text-caution-400" />
                <h2 className="text-xs font-semibold text-slate-100">
                  Extracted records without a match
                </h2>
              </div>
              <Badge variant="warning">{unmatched.length}</Badge>
            </div>
            {unmatched.length === 0 && unmatchedConfirmations.length === 0 ? (
              <EmptyState
                icon={<GitCompareArrows className="h-5 w-5" />}
                title="No unmatched records or confirmations"
                description="Every extracted record currently has a backend match result linked to an internal trade. New uploads are matched automatically."
              />
            ) : (
              <div className="divide-y divide-white/[0.04]">
                {unmatched.map((record) => (
                  <div key={record.id} className="px-4 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-mono text-[11px] font-medium text-slate-200">
                            {record.tradeReference || "No trade reference"}
                          </p>
                          <Badge variant="outline" className="font-mono text-[9px]">
                            {record.document?.format ?? "DOC"}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-300">
                          {record.counterpartyName || "Unidentified counterparty"}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {record.instrumentName || "Unknown instrument"}
                          {record.instrumentTicker ? ` · ${record.instrumentTicker}` : ""}
                          {record.quantity !== null && record.price !== null
                            ? ` · ${formatMoney(record.quantity * record.price, record.currency || "USD", { compact: true })}`
                            : ""}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!canMatch}
                        title={canMatch ? "Run matching" : "Reviewer role required"}
                        onClick={() => {
                          setLinkTargetId(record.id);
                          setSelectedTradeId("");
                        }}
                      >
                        <Link2 className="h-3 w-3" /> Run match
                      </Button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[9px] text-slate-600">
                      <span>{record.document?.file_name ?? "Uploaded document"}</span>
                      <span>Received {formatShortDate(record.createdAt)}</span>
                      <span>
                        Settlement {record.settlementDate ? formatShortDate(record.settlementDate) : "—"}
                      </span>
                      <span>Extracted {Math.round(record.confidence)}% confidence</span>
                    </div>
                  </div>
                ))}
                {unmatchedConfirmations.map((confirmation) => (
                  <UnmatchedConfirmationRow key={confirmation.id} confirmation={confirmation} />
                ))}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
              <div className="flex items-center gap-2">
                <Clock4 className="h-3.5 w-3.5 text-caution-400" />
                <h2 className="text-xs font-semibold text-slate-100">
                  Trades awaiting confirmation
                </h2>
              </div>
              <Badge variant="neutral">{pendingTrades.length}</Badge>
            </div>
            {pendingTrades.length === 0 ? (
              <EmptyState
                icon={<GitCompareArrows className="h-5 w-5" />}
                title="All trades have a match result"
                description="Every internal trade currently has a linked extracted confirmation result."
              />
            ) : (
              <div className="divide-y divide-white/[0.04]">
                {pendingTrades.map((trade: InternalTrade) => (
                  <div
                    key={trade.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5"
                  >
                    <div>
                      <p className="font-mono text-[11px] text-slate-200">
                        {trade.tradeId}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-300">
                        {trade.counterparty}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {trade.instrument.name} ·{" "}
                        {formatUsdCompact(toUsd(trade.quantity * trade.price, trade.currency))}{" "}
                        · settles {formatShortDate(trade.settlementDate)}
                      </p>
                    </div>
                    <Link
                      to={`/trades/${trade.id}`}
                      className="inline-flex items-center gap-1 text-[10px] text-accent-300 transition hover:text-accent-200"
                    >
                      Inspect <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
            {!canMatch ? (
              <p className="border-t border-white/[0.05] px-4 py-3 text-[10px] text-caution-300">
                Your role is read-only. An analyst, operations manager or
                administrator can run manual matching.
              </p>
            ) : null}
            <div className="border-t border-white/[0.05] px-4 py-3 text-[10px] leading-relaxed text-slate-600">
              The backend automatically creates a match result for every extracted
              record. Manual matching can rerun deterministic matching, but forced
              association to a different trade is only possible when the backend
              allows it for that record.
            </div>
          </section>
        </div>
      )}

      <Dialog
        open={diffTarget !== null}
        onClose={() => setDiffTarget(null)}
        title={
          diffTarget
            ? `Discrepancy diff · ${diffTarget.internalTrade.tradeId}`
            : "Discrepancy diff"
        }
        description={
          diffTarget
            ? `Internal book (-) compared with ${
                diffTarget.confirmation?.confirmationRef ?? "the extracted confirmation"
              } (+). Review differences before approving any correction.`
            : undefined
        }
        size="xl"
        footer={
          <>
            <Button variant="ghost" size="md" onClick={() => setDiffTarget(null)}>
              Close
            </Button>
            {diffTarget ? (
              <Link
                to={`/trades/${diffTarget.internalTrade.id}`}
                className={buttonStyles("primary", "md")}
              >
                Open trade record <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </>
        }
      >
        {diffTarget ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
              <MatchStatusBadge status={diffTarget.status} />
              <span>
                {diffTarget.internalTrade.instrument.name} ·{" "}
                {diffTarget.internalTrade.counterparty}
              </span>
              {diffTarget.confirmation ? (
                <span className="font-mono text-slate-600">
                  {diffTarget.confirmation.confirmationRef}
                </span>
              ) : null}
            </div>
            <MatchDiffViewer
              fields={diffTarget.match?.fields ?? []}
              defaultDifferencesOnly={
                (diffTarget.match?.discrepancies.length ?? 0) > 0
              }
            />
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={linkTarget !== null}
        onClose={() => setLinkTargetId(null)}
        title="Run manual match"
        description="Re-run deterministic matching for an extracted record. You can optionally provide a trade ID for backend-side forced matching when supported."
        footer={
          <>
            <Button variant="ghost" size="md" onClick={() => setLinkTargetId(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={() => void handleManualMatch()}
              disabled={!linkTarget || !canMatch}
              loading={linking}
            >
              <Link2 className="h-3.5 w-3.5" /> Run match
            </Button>
          </>
        }
      >
        {linkTarget ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] text-slate-200">
                  {linkTarget.tradeReference || linkTarget.document?.file_name || "Extracted record"}
                </p>
                <Badge variant="warning">No match result</Badge>
              </div>
              <p className="mt-1.5 text-xs text-slate-300">
                {linkTarget.counterpartyName || "Unidentified counterparty"} · {linkTarget.instrumentName || "Unknown instrument"}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] text-slate-500">
                <span>
                  Quantity{" "}
                  <span className="tabular-nums text-slate-300">
                    {linkTarget.quantity?.toLocaleString() ?? "—"}
                  </span>
                </span>
                <span>
                  Price{" "}
                  <span className="tabular-nums text-slate-300">
                    {linkTarget.price !== null
                      ? formatMoney(linkTarget.price, linkTarget.currency || "USD")
                      : "—"}
                  </span>
                </span>
                <span>Trade date {linkTarget.tradeDate ? formatDate(linkTarget.tradeDate) : "—"}</span>
                <span>Settlement {linkTarget.settlementDate ? formatDate(linkTarget.settlementDate) : "—"}</span>
              </div>
            </div>

            <div>
              <Label htmlFor="candidate-trade">Internal trade (optional)</Label>
              <Select
                id="candidate-trade"
                value={selectedTradeId}
                onChange={(event) => setSelectedTradeId(event.target.value)}
              >
                <option value="">Let backend select best match</option>
                {pendingTrades.map((trade) => (
                  <option key={trade.id} value={trade.id}>
                    {trade.tradeId} · {trade.counterparty} · {trade.instrument.ticker}
                  </option>
                ))}
              </Select>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                Forced association is subject to backend constraints. If the record
                already has a match result or the trade is already associated, the
                API will return an error.
              </p>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function UnmatchedConfirmationRow({
  confirmation,
}: {
  confirmation: BrokerConfirmation;
}) {
  return (
    <div className="px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-mono text-[11px] font-medium text-slate-200">
              {confirmation.confirmationRef}
            </p>
            <Badge variant="outline" className="font-mono text-[9px]">
              {confirmation.document.format}
            </Badge>
            <Badge variant="warning" className="text-[9px]">
              Backend unmatched
            </Badge>
          </div>
          <p className="mt-1 text-[11px] text-slate-300">
            {confirmation.counterparty || "Unidentified counterparty"}
          </p>
          <p className="text-[10px] text-slate-500">
            {confirmation.instrument.name || "Unknown instrument"}
            {confirmation.instrument.ticker ? ` · ${confirmation.instrument.ticker}` : ""}
            {` · ${formatMoney(confirmation.quantity * confirmation.price, confirmation.currency || "USD", { compact: true })}`}
          </p>
        </div>
      </div>
      <p className="mt-2 text-[9px] leading-relaxed text-slate-600">
        The backend produced an unmatched match result. Forced association to a
        different trade is not supported for an existing match result; upload a
        new extracted record when an explicit manual association is required.
      </p>
    </div>
  );
}
