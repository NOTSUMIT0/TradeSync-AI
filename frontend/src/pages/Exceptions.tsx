import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRight,
  ChevronRight,
  Download,
  FilterX,
  Flame,
  Search,
  Settings2,
  ShieldAlert,
  Timer,
  Wallet,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import type { ExceptionView } from "@/types";
import { getExceptionViews } from "@/lib/selectors";
import { EXCEPTION_CATEGORIES } from "@/lib/matching";
import {
  cn,
  daysUntil,
  downloadCsv,
  formatShortDate,
  formatUsdCompact,
} from "@/lib/utils";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/input";
import { Button, buttonStyles } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  ExceptionStatusBadge,
  PriorityBadge,
  RiskBadge,
} from "@/components/common/badges";

function exceptionTradeRef(exception: ExceptionView): string {
  return (
    exception.internalTrade?.tradeId ??
    exception.tradeReference ??
    "Unmatched confirmation"
  );
}

function exceptionCounterparty(exception: ExceptionView): string {
  return (
    exception.internalTrade?.counterparty ??
    exception.counterpartyName ??
    "Unidentified counterparty"
  );
}

function exceptionInstrument(exception: ExceptionView): string {
  if (exception.internalTrade) {
    return `${exception.internalTrade.instrument.name} · ${exception.internalTrade.instrument.ticker}`;
  }
  const record = exception.extractedRecord;
  const parts = [record?.instrumentName, record?.instrumentTicker].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "No linked internal trade";
}
import { ExceptionCategoryLabel } from "@/components/common/ExceptionCategory";

export function ExceptionsPage() {
  const { state } = useApp();
  const navigate = useNavigate();
  const { toast } = useToast();

  const allExceptions = useMemo(() => getExceptionViews(state), [state]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [risk, setRisk] = useState("all");
  const [status, setStatus] = useState("all");
  const [reviewer, setReviewer] = useState("all");

  const reviewers = useMemo(
    () =>
      [
        ...new Set(
          allExceptions
            .map((exception) => exception.assignedReviewer)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [allExceptions],
  );

  const unresolved = useMemo(
    () => allExceptions.filter((item) => item.status !== "resolved"),
    [allExceptions],
  );

  const stats = useMemo(
    () => ({
      unresolved: unresolved.length,
      awaitingApproval: unresolved.filter(
        (item) => item.approvalStatus === "pending",
      ).length,
      highRisk: unresolved.filter(
        (item) => item.riskLevel === "critical" || item.riskLevel === "high",
      ).length,
      exposure: unresolved.reduce(
        (total, item) => total + item.exposureUsd,
        0,
      ),
    }),
    [unresolved],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allExceptions.filter((exception) => {
      if (category !== "all" && exception.category !== category) return false;
      if (risk !== "all" && exception.riskLevel !== risk) return false;
      if (status !== "all" && exception.status !== status) return false;
      if (reviewer !== "all") {
        if (reviewer === "unassigned" && exception.assignedReviewer) return false;
        if (reviewer !== "unassigned" && exception.assignedReviewer !== reviewer)
          return false;
      }
      if (!q) return true;
      return [
        exception.id,
        exceptionTradeRef(exception),
        exceptionCounterparty(exception),
        exceptionInstrument(exception),
        exception.category,
        exception.assignedReviewer ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [allExceptions, category, query, reviewer, risk, status]);

  const filtersActive =
    query !== "" ||
    category !== "all" ||
    risk !== "all" ||
    status !== "all" ||
    reviewer !== "all";

  const clearFilters = () => {
    setQuery("");
    setCategory("all");
    setRisk("all");
    setStatus("all");
    setReviewer("all");
  };

  const columns = useMemo<ColumnDef<ExceptionView>[]>(
    () => [
      {
        id: "exception",
        header: "Exception",
        accessorFn: (row) => row.id,
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[11px] font-medium text-slate-200">
              {row.original.id}
            </p>
            <p className="mt-0.5 font-mono text-[9px] text-slate-600">
              {exceptionTradeRef(row.original)}
            </p>
          </div>
        ),
      },
      {
        id: "counterparty",
        header: "Trade / counterparty",
        accessorFn: (row) => exceptionCounterparty(row),
        cell: ({ row }) => (
          <div>
            <p className="text-[11px] text-slate-300">
              {exceptionCounterparty(row.original)}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {exceptionInstrument(row.original)}
            </p>
          </div>
        ),
      },
      {
        id: "category",
        header: "Category",
        accessorFn: (row) => row.category,
        cell: ({ row }) => (
          <ExceptionCategoryLabel category={row.original.category} />
        ),
      },
      {
        id: "risk",
        header: "Risk",
        accessorFn: (row) => row.riskScore,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[12px] font-semibold tabular-nums text-slate-100">
                  {row.original.riskScore}
                </span>
                <PriorityBadge priority={row.original.priority} />
              </div>
              <div className="mt-1">
                <RiskBadge level={row.original.riskLevel} />
              </div>
            </div>
          </div>
        ),
      },
      {
        id: "exposure",
        header: "Exposure",
        accessorFn: (row) => row.exposureUsd,
        cell: ({ row }) => (
          <span className="font-mono text-[11px] tabular-nums text-slate-300">
            {formatUsdCompact(row.original.exposureUsd)}
          </span>
        ),
      },
      {
        id: "deadline",
        header: "Settlement",
        accessorFn: (row) => row.settlementDeadline,
        cell: ({ row }) => {
          const days = daysUntil(row.original.settlementDeadline);
          return (
            <div>
              <p className="text-[11px] text-slate-300">
                {formatShortDate(row.original.settlementDeadline)}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-[9px]",
                  days <= 1
                    ? "text-critical-400"
                    : days <= 3
                      ? "text-caution-400"
                      : "text-slate-600",
                )}
              >
                {days < 0
                  ? `${Math.abs(days)}d overdue`
                  : days === 0
                    ? "Due today"
                    : `in ${days} day${days === 1 ? "" : "s"}`}
              </p>
            </div>
          );
        },
      },
      {
        id: "reviewer",
        header: "Reviewer",
        accessorFn: (row) => row.assignedReviewer ?? "Unassigned",
        cell: ({ row }) =>
          row.original.assignedReviewer ? (
            <span className="text-[11px] text-slate-300">
              {row.original.assignedReviewer}
            </span>
          ) : (
            <span className="text-[10px] italic text-slate-600">Unassigned</span>
          ),
      },
      {
        id: "status",
        header: "Status",
        accessorFn: (row) => row.status,
        cell: ({ row }) => (
          <ExceptionStatusBadge status={row.original.status} />
        ),
      },
      {
        id: "open",
        header: "",
        enableSorting: false,
        cell: () => (
          <ChevronRight className="h-3.5 w-3.5 text-slate-600 group-hover:text-slate-300" />
        ),
      },
    ],
    [],
  );

  const exportCsv = () => {
    downloadCsv(
      "tradesync-exceptions.csv",
      [
        "Exception ID",
        "Trade ID",
        "Counterparty",
        "Category",
        "Risk Score",
        "Risk Level",
        "Priority",
        "Exposure USD",
        "Settlement Deadline",
        "Reviewer",
        "Status",
        "Created",
      ],
      filtered.map((exception) => [
        exception.id,
        exceptionTradeRef(exception),
        exceptionCounterparty(exception),
        exception.category,
        exception.riskScore,
        exception.riskLevel,
        exception.priority,
        Math.round(exception.exposureUsd),
        formatShortDate(exception.settlementDeadline),
        exception.assignedReviewer ?? "Unassigned",
        exception.status,
        exception.createdAt,
      ]),
    );
    toast({
      title: "Exception queue exported",
      description: `${filtered.length} records written to CSV.`,
      type: "success",
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Exception management"
        title="Exception queue"
        description="Risk-ranked trade discrepancies with reviewer assignment, approval and correction workflows. Every action is attributable and audited."
        actions={
          <>
            <Link to="/settings" className={buttonStyles("secondary", "md")}>
              <Settings2 className="h-3.5 w-3.5" /> Risk thresholds
            </Link>
            <Button variant="secondary" size="md" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export queue
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Unresolved exceptions",
            value: String(stats.unresolved),
            icon: <ShieldAlert className="h-3.5 w-3.5" />,
            tone: "text-critical-400",
            sub: `${allExceptions.length - stats.unresolved} resolved`,
          },
          {
            label: "Awaiting approval",
            value: String(stats.awaitingApproval),
            icon: <Flame className="h-3.5 w-3.5" />,
            tone: "text-caution-400",
            sub: "pending approver review",
          },
          {
            label: "Open exposure",
            value: formatUsdCompact(stats.exposure),
            icon: <Wallet className="h-3.5 w-3.5" />,
            tone: "text-caution-400",
            sub: `${stats.highRisk} high or critical`,
          },
          {
            label: "Avg. risk score",
            value:
              unresolved.length === 0
                ? "—"
                : (
                    unresolved.reduce(
                      (total, item) => total + item.riskScore,
                      0,
                    ) / unresolved.length
                  ).toFixed(0),
            icon: <Timer className="h-3.5 w-3.5" />,
            tone: "text-slate-100",
            sub: "unresolved weighted",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-white/[0.06] bg-ink-900/50 px-4 py-3"
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] text-slate-500">{item.label}</p>
              <span className="text-slate-600">{item.icon}</span>
            </div>
            <p className={cn("mt-1 text-lg font-semibold tabular-nums", item.tone)}>
              {item.value}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">{item.sub}</p>
          </div>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.06] bg-ink-900/50 p-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Label htmlFor="exception-search">Search</Label>
          <Search className="pointer-events-none absolute bottom-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
          <Input
            id="exception-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ID, trade, counterparty…"
            className="pl-9"
          />
        </div>
        <div>
          <Label htmlFor="exception-category">Category</Label>
          <Select
            id="exception-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="all">All categories</option>
            {EXCEPTION_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="exception-risk">Risk</Label>
          <Select
            id="exception-risk"
            value={risk}
            onChange={(event) => setRisk(event.target.value)}
          >
            <option value="all">All risk levels</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="exception-status">Status</Label>
          <Select
            id="exception-status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="in_review">In review</option>
            <option value="escalated">Escalated</option>
            <option value="resolved">Resolved</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="exception-reviewer">Reviewer</Label>
          <Select
            id="exception-reviewer"
            value={reviewer}
            onChange={(event) => setReviewer(event.target.value)}
          >
            <option value="all">All reviewers</option>
            <option value="unassigned">Unassigned</option>
            {reviewers.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-end">
          {filtersActive ? (
            <Button
              variant="ghost"
              size="md"
              className="w-full"
              onClick={clearFilters}
            >
              <FilterX className="h-3.5 w-3.5" /> Clear
            </Button>
          ) : (
            <div className="w-full rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2 text-center text-[10px] text-slate-500">
              {unresolved.length} pending review
            </div>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
        <DataTable
          columns={columns}
          data={filtered}
          pageSize={10}
          initialSort={[{ id: "risk", desc: true }]}
          onRowClick={(row) => navigate(`/exceptions/${row.id}`)}
          getRowId={(row) => row.id}
          rowClassName={(row) =>
            row.status === "escalated"
              ? "bg-critical-500/[0.035] hover:bg-critical-500/[0.06]"
              : row.status === "resolved"
                ? "opacity-70"
                : undefined
          }
          emptyMessage="No exceptions match the current filters."
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
        <p>
          AI never alters trade records. Corrections require reviewer
          authorization and produce audit entries.
        </p>
        <Link
          to="/audit"
          className="inline-flex items-center gap-1 text-accent-300 transition hover:text-accent-200"
        >
          Review audit trail <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
