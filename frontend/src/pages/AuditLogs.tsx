import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRight,
  Bot,
  CheckCheck,
  Cpu,
  Download,
  FilterX,
  History,
  Lock,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { AuditEvent, AuditEventType } from "@/types";
import { useApp } from "@/store/AppStore";
import {
  addDays,
  cn,
  downloadCsv,
  formatDateTime,
  formatShortDate,
  timeAgo,
} from "@/lib/utils";
import { usePageReady } from "@/lib/usePageReady";
import { PageHeader } from "@/components/common/PageHeader";
import { DataTable } from "@/components/ui/data-table";
import { Input, Label, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";

const EVENT_TYPES: AuditEventType[] = [
  "Document uploaded",
  "Extraction completed",
  "Matching initiated",
  "Matching completed",
  "Exception created",
  "Reviewer assigned",
  "Broker verification requested",
  "Exception escalated",
  "Approval granted",
  "Exception resolved",
  "Confirmation generated",
  "Settings updated",
  "Manual match linked",
];

const EVENT_STYLES: Record<
  string,
  { variant: "neutral" | "success" | "warning" | "danger" | "accent" | "critical" }
> = {
  "Document uploaded": { variant: "neutral" },
  "Extraction completed": { variant: "accent" },
  "Matching initiated": { variant: "neutral" },
  "Matching completed": { variant: "accent" },
  "Exception created": { variant: "danger" },
  "Reviewer assigned": { variant: "warning" },
  "Broker verification requested": { variant: "warning" },
  "Exception escalated": { variant: "critical" },
  "Approval granted": { variant: "accent" },
  "Exception resolved": { variant: "success" },
  "Confirmation generated": { variant: "success" },
  "Settings updated": { variant: "neutral" },
  "Manual match linked": { variant: "warning" },
};

export function AuditLogsPage() {
  const { state } = useApp();
  const { toast } = useToast();
  const ready = usePageReady();
  const [query, setQuery] = useState("");
  const [eventType, setEventType] = useState("all");
  const [actorType, setActorType] = useState("all");
  const [range, setRange] = useState("all");
  const [selected, setSelected] = useState<AuditEvent | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = new Date();
    return state.auditLogs.filter((event) => {
      if (eventType !== "all" && event.eventType !== eventType) return false;
      if (actorType !== "all" && event.actorType !== actorType) return false;
      if (range !== "all") {
        const days = range === "1d" ? 1 : range === "7d" ? 7 : 30;
        if (new Date(event.timestamp) < addDays(now, -days)) return false;
      }
      if (!q) return true;
      return [
        event.id,
        event.eventType,
        event.actor,
        event.tradeId ?? "",
        event.description,
        event.previousStatus ?? "",
        event.newStatus ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [actorType, eventType, query, range, state.auditLogs]);

  const stats = useMemo(
    () => ({
      total: state.auditLogs.length,
      human: state.auditLogs.filter((event) => event.actorType === "human").length,
      system: state.auditLogs.filter((event) => event.actorType === "system").length,
      ai: state.auditLogs.filter((event) => event.actorType === "ai").length,
    }),
    [state.auditLogs],
  );

  const filtersActive =
    query !== "" || eventType !== "all" || actorType !== "all" || range !== "all";

  const columns = useMemo<ColumnDef<AuditEvent>[]>(
    () => [
      {
        id: "event",
        header: "Event",
        accessorFn: (row) => row.id,
        cell: ({ row }) => (
          <div>
            <p className="font-mono text-[10px] font-medium text-slate-200">
              {row.original.id}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {formatShortDate(row.original.timestamp)}
            </p>
          </div>
        ),
      },
      {
        id: "timestamp",
        header: "Timestamp",
        accessorFn: (row) => row.timestamp,
        cell: ({ row }) => (
          <div>
            <p className="text-[10px] text-slate-300">
              {formatDateTime(row.original.timestamp)}
            </p>
            <p className="mt-0.5 text-[9px] text-slate-600">
              {timeAgo(row.original.timestamp)}
            </p>
          </div>
        ),
      },
      {
        id: "actor",
        header: "Actor",
        accessorFn: (row) => row.actor,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-md border",
                row.original.actorType === "human"
                  ? "border-accent-500/20 bg-accent-500/[0.06] text-accent-300"
                  : row.original.actorType === "ai"
                    ? "border-[#a78bfa]/20 bg-[#a78bfa]/[0.06] text-[#a78bfa]"
                    : "border-white/[0.08] bg-white/[0.03] text-slate-400",
              )}
            >
              {row.original.actorType === "human" ? (
                <UserRound className="h-3 w-3" />
              ) : row.original.actorType === "ai" ? (
                <Bot className="h-3 w-3" />
              ) : (
                <Cpu className="h-3 w-3" />
              )}
            </span>
            <div>
              <p className="text-[10px] text-slate-300">{row.original.actor}</p>
              <p className="text-[9px] capitalize text-slate-600">
                {row.original.actorType}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: "trade",
        header: "Trade",
        accessorFn: (row) => row.tradeId ?? "",
        cell: ({ row }) =>
          row.original.tradeId ? (
            <span className="font-mono text-[10px] text-slate-400">
              {row.original.tradeId}
            </span>
          ) : (
            <span className="text-[9px] italic text-slate-600">Platform</span>
          ),
      },
      {
        id: "type",
        header: "Event type",
        accessorFn: (row) => row.eventType,
        cell: ({ row }) => (
          <Badge
            variant={EVENT_STYLES[row.original.eventType]?.variant ?? "neutral"}
            className="text-[9px]"
          >
            {row.original.eventType}
          </Badge>
        ),
      },
      {
        id: "description",
        header: "Description",
        enableSorting: false,
        cell: ({ row }) => (
          <p className="max-w-[360px] truncate text-[10px] text-slate-400">
            {row.original.description}
          </p>
        ),
      },
      {
        id: "transition",
        header: "Status",
        enableSorting: false,
        cell: ({ row }) =>
          row.original.previousStatus || row.original.newStatus ? (
            <span className="inline-flex items-center gap-1 text-[9px]">
              <span className="text-slate-500">
                {row.original.previousStatus ?? "—"}
              </span>
              <ArrowRight className="h-2.5 w-2.5 text-slate-600" />
              <span className="text-slate-300">
                {row.original.newStatus ?? "—"}
              </span>
            </span>
          ) : (
            <span className="text-[9px] text-slate-600">—</span>
          ),
      },
    ],
    [],
  );

  const exportCsv = () => {
    downloadCsv(
      "tradesync-audit-log.csv",
      [
        "Event ID",
        "Timestamp",
        "Actor",
        "Actor Type",
        "Trade ID",
        "Event Type",
        "Description",
        "Previous Status",
        "New Status",
      ],
      filtered.map((event) => [
        event.id,
        formatDateTime(event.timestamp),
        event.actor,
        event.actorType,
        event.tradeId ?? "",
        event.eventType,
        event.description,
        event.previousStatus ?? "",
        event.newStatus ?? "",
      ]),
    );
    toast({
      title: "Audit log exported",
      description: `${filtered.length} events exported to CSV.`,
      type: "success",
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Audit logs"
        description="Append-only event history for document intake, AI extraction, matching, exception handling and human approvals."
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">
              <Lock className="h-3 w-3" /> Append-only in production
            </Badge>
            <Badge variant="neutral">
              <ShieldCheck className="h-3 w-3" /> Stamped with actor & timestamp
            </Badge>
            <span className="text-[10px] text-slate-500">
              {stats.total} events in session
            </span>
          </div>
        }
        actions={
          <Button variant="secondary" size="md" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: "Total events",
            value: stats.total,
            icon: <History className="h-3.5 w-3.5" />,
            tone: "text-slate-100",
          },
          {
            label: "Human actions",
            value: stats.human,
            icon: <UserRound className="h-3.5 w-3.5" />,
            tone: "text-accent-300",
          },
          {
            label: "System events",
            value: stats.system,
            icon: <Cpu className="h-3.5 w-3.5" />,
            tone: "text-slate-300",
          },
          {
            label: "AI extraction events",
            value: stats.ai,
            icon: <Bot className="h-3.5 w-3.5" />,
            tone: "text-[#a78bfa]",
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
          </div>
        ))}
      </div>

      <div className="mb-3 grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.06] bg-ink-900/50 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Label htmlFor="audit-search">Search events</Label>
          <Search className="pointer-events-none absolute bottom-2.5 left-3 h-3.5 w-3.5 text-slate-500" />
          <Input
            id="audit-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Event ID, actor, trade, description…"
            className="pl-9"
          />
        </div>
        <div>
          <Label htmlFor="audit-type">Event type</Label>
          <Select
            id="audit-type"
            value={eventType}
            onChange={(event) => setEventType(event.target.value)}
          >
            <option value="all">All event types</option>
            {EVENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="audit-actor">Actor type</Label>
          <Select
            id="audit-actor"
            value={actorType}
            onChange={(event) => setActorType(event.target.value)}
          >
            <option value="all">All actors</option>
            <option value="human">Human</option>
            <option value="system">System</option>
            <option value="ai">AI</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="audit-range">Time range</Label>
          <Select
            id="audit-range"
            value={range}
            onChange={(event) => setRange(event.target.value)}
          >
            <option value="all">All time</option>
            <option value="1d">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </Select>
        </div>
        {filtersActive ? (
          <div className="flex items-end">
            <Button
              variant="ghost"
              size="md"
              className="w-full"
              onClick={() => {
                setQuery("");
                setEventType("all");
                setActorType("all");
                setRange("all");
              }}
            >
              <FilterX className="h-3.5 w-3.5" /> Clear filters
            </Button>
          </div>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900/60 shadow-card">
        {!ready ? (
          <TableSkeleton rows={8} />
        ) : (
          <DataTable
            columns={columns}
            data={filtered}
            pageSize={12}
            initialSort={[{ id: "timestamp", desc: true }]}
            onRowClick={(row) => setSelected(row)}
            getRowId={(row) => row.id}
            emptyMessage="No audit events match the current filters."
          />
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2.5 text-[10px] text-slate-500">
        <Lock className="h-3 w-3 text-accent-400/70" />
        Audit entries are generated for every upload, extraction, assignment,
        approval, escalation and resolution. Production records are append-only
        and retained for regulatory review.
      </div>

      <Dialog
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.eventType ?? "Audit event"}
        description={selected ? `${selected.id} · ${formatDateTime(selected.timestamp)}` : undefined}
        size="md"
        footer={
          <Button variant="secondary" size="md" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent-500/20 bg-accent-500/[0.06] text-accent-300">
                {selected.actorType === "human" ? (
                  <UserRound className="h-4 w-4" />
                ) : selected.actorType === "ai" ? (
                  <Bot className="h-4 w-4" />
                ) : (
                  <Cpu className="h-4 w-4" />
                )}
              </span>
              <div>
                <p className="text-xs font-medium text-slate-200">
                  {selected.actor}
                </p>
                <p className="mt-0.5 text-[10px] capitalize text-slate-500">
                  {selected.actorType} actor ·{" "}
                  {timeAgo(selected.timestamp)}
                </p>
              </div>
              <Badge
                variant={EVENT_STYLES[selected.eventType]?.variant ?? "neutral"}
                className="ml-auto text-[9px]"
              >
                {selected.eventType}
              </Badge>
            </div>
            <div>
              <p className="text-[9px] uppercase tracking-wider text-slate-600">
                Description
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {selected.description}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <p className="text-[9px] text-slate-600">Trade reference</p>
                <p className="mt-1 font-mono text-[10px] text-slate-300">
                  {selected.tradeId ?? "Platform"}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <p className="text-[9px] text-slate-600">Event ID</p>
                <p className="mt-1 font-mono text-[10px] text-slate-300">
                  {selected.id}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <p className="text-[9px] text-slate-600">Previous status</p>
                <p className="mt-1 text-[10px] text-slate-300">
                  {selected.previousStatus ?? "—"}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <p className="text-[9px] text-slate-600">New status</p>
                <p className="mt-1 text-[10px] text-slate-300">
                  {selected.newStatus ?? "—"}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <CheckCheck className="mt-0.5 h-3 w-3 text-positive-400/70" />
              <p className="text-[9px] leading-relaxed text-slate-500">
                This audit record is immutable in production. Corrections create
                new events rather than overwriting history.
              </p>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
