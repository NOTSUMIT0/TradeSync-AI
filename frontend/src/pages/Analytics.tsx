import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock4,
  Download,
  Flame,
  Gauge,
  Percent,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import {
  getCounterpartyExposure,
  getExceptionDistribution,
  getExceptionViews,
  getKpis,
  getMatchRateTrend,
  getResolutionByCategory,
  getRiskDistribution,
  getVolumeSeries,
  getWeeklyVolume,
} from "@/lib/selectors";
import {
  downloadCsv,
  formatNumber,
  formatPercent,
  formatUsdCompact,
  toUsd,
} from "@/lib/utils";
import { usePageReady } from "@/lib/usePageReady";
import { PageHeader } from "@/components/common/PageHeader";
import { KpiCard } from "@/components/dashboard/KpiCard";
import {
  ChartCard,
  ChartLegend,
  ChartTooltip,
} from "@/components/dashboard/ChartCard";
import { Button } from "@/components/ui/button";
import { Skeleton, KpiSkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const CATEGORY_COLORS = [
  "#fbbf24",
  "#fb7185",
  "#22d3ee",
  "#a78bfa",
  "#94a3b8",
  "#f472b6",
];

const RISK_COLORS: Record<string, string> = {
  critical: "#f43f5e",
  high: "#fb7185",
  medium: "#fbbf24",
  low: "#34d399",
};

export function AnalyticsPage() {
  const { state } = useApp();
  const { toast } = useToast();
  const ready = usePageReady();
  const [period, setPeriod] = useState<"daily" | "weekly">("daily");

  const kpis = useMemo(() => getKpis(state), [state]);
  const volume = useMemo(
    () => (period === "daily" ? getVolumeSeries(state) : getWeeklyVolume(state)),
    [period, state],
  );
  const rateTrend = useMemo(() => getMatchRateTrend(state), [state]);
  const distribution = useMemo(
    () => getExceptionDistribution(state, true),
    [state],
  );
  const risk = useMemo(() => getRiskDistribution(state), [state]);
  const resolution = useMemo(() => getResolutionByCategory(state), [state]);
  const exposure = useMemo(() => getCounterpartyExposure(state), [state]);
  const exceptionViews = useMemo(() => getExceptionViews(state), [state]);
  const highRiskExposure = useMemo(
    () =>
      exceptionViews
        .filter(
          (exception) =>
            exception.status !== "resolved" &&
            (exception.riskLevel === "high" ||
              exception.riskLevel === "critical"),
        )
        .reduce((total, exception) => total + exception.exposureUsd, 0),
    [exceptionViews],
  );

  const totalNotional = useMemo(
    () =>
      state.internalTrades.reduce(
        (total, trade) =>
          total + toUsd(trade.quantity * trade.price, trade.currency),
        0,
      ),
    [state.internalTrades],
  );

  const unresolved = state.exceptions.filter(
    (exception) => exception.status !== "resolved",
  );
  const resolved = state.exceptions.filter(
    (exception) => exception.status === "resolved",
  );
  const totalExceptions = distribution.reduce(
    (total, item) => total + item.value,
    0,
  );
  const unresolvedRisk = risk.reduce((total, item) => total + item.value, 0);
  const maxExposure = Math.max(
    ...exposure.map((item) => item.exposure),
    1,
  );

  const exportReport = () => {
    const rows: (string | number)[][] = [
      ["Total trades processed", kpis.totalProcessed],
      ["Successfully matched", kpis.matched],
      ["Automated match rate", `${kpis.matchRate.toFixed(2)}%`],
      [
        "Average resolution time",
        kpis.averageResolutionHours === null
          ? "n/a"
          : `${kpis.averageResolutionHours.toFixed(1)} hours`,
      ],
      ["Open exceptions", kpis.pendingExceptions],
      ["High-risk exceptions", kpis.highRisk],
      ["Resolved exceptions", kpis.resolvedExceptions],
      ["Total notional processed (USD)", Math.round(totalNotional)],
      [],
      ["Exception category", "Count"],
      ...distribution.map((item) => [item.name, item.value]),
      [],
      ["Risk level", "Open count"],
      ...risk.map((item) => [item.name, item.value]),
    ];
    downloadCsv("tradesync-analytics.csv", ["Metric", "Value"], rows);
    toast({
      title: "Analytics exported",
      description: "The operational summary has been written to CSV.",
      type: "success",
    });
  };

  if (!ready) {
    return (
      <div>
        <div className="mb-6 space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-3 w-full max-w-xl" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <KpiSkeleton key={index} />
          ))}
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Skeleton className="h-[340px] xl:col-span-2" />
          <Skeleton className="h-[340px]" />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Operational intelligence"
        title="Analytics"
        description="Performance analytics across reconciliation throughput, automated matching, exception resolution and financial risk. Metrics are calculated from the active demo dataset."
        meta={
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
            <span className="rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1">
              Last 14 days
            </span>
            <span className="rounded border border-white/[0.06] bg-white/[0.02] px-2 py-1">
              {state.brokerConfirmations.length} confirmations ·{" "}
              {state.internalTrades.length} internal trades
            </span>
            <span className="rounded border border-accent-500/20 bg-accent-500/[0.05] px-2 py-1 text-accent-300">
              Synthetic dataset
            </span>
          </div>
        }
        actions={
          <Button variant="secondary" size="md" onClick={exportReport}>
            <Download className="h-3.5 w-3.5" /> Export report
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          label="Trades processed"
          value={formatNumber(kpis.totalProcessed)}
          icon={<BarChart3 className="h-3.5 w-3.5" />}
          sub={`${formatUsdCompact(totalNotional)} notional`}
        />
        <KpiCard
          label="Automated match rate"
          value={formatPercent(kpis.matchRate)}
          icon={<Percent className="h-3.5 w-3.5" />}
          tone="positive"
          sub={`${kpis.matched} of ${kpis.matched + totalExceptions} compared`}
        />
        <KpiCard
          label="Avg. resolution time"
          value={
            kpis.averageResolutionHours === null
              ? "—"
              : `${kpis.averageResolutionHours.toFixed(1)}h`
          }
          icon={<Clock4 className="h-3.5 w-3.5" />}
          tone="accent"
          sub={`${resolved.length} exceptions resolved`}
        />
        <KpiCard
          label="Open exceptions"
          value={formatNumber(kpis.pendingExceptions)}
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          tone="warning"
          sub={`${unresolved.filter((item) => item.status === "escalated").length} escalated`}
        />
        <KpiCard
          label="High-risk exposure"
          value={formatUsdCompact(highRiskExposure)}
          icon={<Flame className="h-3.5 w-3.5" />}
          tone="danger"
          sub={`${kpis.highRisk} high/critical exceptions`}
        />
        <KpiCard
          label="Matched notional"
          value={formatUsdCompact(
            state.internalTrades
              .filter((trade) =>
                state.brokerConfirmations.some(
                  (confirmation) =>
                    confirmation.internalTradeId === trade.id,
                ),
              )
              .reduce(
                (total, trade) =>
                  total + toUsd(trade.quantity * trade.price, trade.currency),
                0,
              ),
          )}
          icon={<Wallet className="h-3.5 w-3.5" />}
          sub="confirmed against broker"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <ChartCard
          title="Processing volume"
          description={
            period === "daily"
              ? "Confirmations received per day"
              : "Confirmations received per week"
          }
          className="xl:col-span-2"
          actions={
            <div className="flex items-center gap-2">
              <Tabs
                variant="pills"
                value={period}
                onValueChange={setPeriod}
                items={[
                  { value: "daily", label: "Daily" },
                  { value: "weekly", label: "Weekly" },
                ]}
              />
            </div>
          }
          footer={`Total volume in window: ${volume.reduce((total, item) => total + item.volume, 0)} documents`}
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={volume}
                margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="rgba(148,163,184,0.06)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: "#64748b" }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9, fill: "#64748b" }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                />
                <Bar
                  dataKey="matched"
                  name="Matched"
                  stackId="volume"
                  fill="#34d399"
                  fillOpacity={0.8}
                  barSize={period === "daily" ? 12 : 36}
                />
                <Bar
                  dataKey="exceptions"
                  name="Exceptions"
                  stackId="volume"
                  fill="#fb7185"
                  fillOpacity={0.85}
                  barSize={period === "daily" ? 12 : 36}
                />
                <Bar
                  dataKey="pending"
                  name="Pending"
                  stackId="volume"
                  fill="#22d3ee"
                  fillOpacity={0.35}
                  radius={[3, 3, 0, 0]}
                  barSize={period === "daily" ? 12 : 36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2">
            <ChartLegend
              items={[
                { label: "Matched", color: "#34d399" },
                { label: "Exceptions", color: "#fb7185" },
                { label: "Pending / unlinked", color: "#22d3ee" },
              ]}
            />
          </div>
        </ChartCard>

        <ChartCard
          title="High-risk distribution"
          description="Unresolved exceptions by severity"
          actions={<Flame className="h-3.5 w-3.5 text-critical-400/70" />}
        >
          <div className="relative mx-auto h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={risk}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={78}
                  paddingAngle={3}
                  stroke="none"
                >
                  {risk.map((item) => (
                    <Cell
                      key={item.name}
                      fill={RISK_COLORS[item.name] ?? "#64748b"}
                    />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-semibold tabular-nums text-white">
                {unresolvedRisk}
              </span>
              <span className="text-[8px] uppercase tracking-wider text-slate-500">
                open exceptions
              </span>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {risk.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between rounded-md bg-white/[0.02] px-2 py-1.5 text-[10px]"
              >
                <span className="flex items-center gap-1.5 capitalize text-slate-400">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: RISK_COLORS[item.name] ?? "#64748b" }}
                  />
                  {item.name}
                </span>
                <span className="tabular-nums text-slate-200">{item.value}</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Automated match rate trend"
          description="Cumulative match rate across received confirmations"
          actions={
            <ChartLegend
              items={[
                {
                  label: "Latest",
                  color: "#22d3ee",
                  value: formatPercent(rateTrend[rateTrend.length - 1].rate),
                },
              ]}
            />
          }
        >
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={rateTrend}
                margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="rateFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(148,163,184,0.06)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: "#64748b" }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={26}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 9, fill: "#64748b" }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  tickFormatter={(value: number) => `${value}%`}
                />
                <Tooltip
                  content={<ChartTooltip suffix="%" />}
                  cursor={{ stroke: "rgba(255,255,255,0.08)" }}
                />
                <Area
                  type="monotone"
                  dataKey="rate"
                  name="Match rate"
                  stroke="#22d3ee"
                  strokeWidth={1.8}
                  fill="url(#rateFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Exception distribution"
          description="All recorded exceptions by category"
          actions={
            <span className="text-[10px] text-slate-500">
              {totalExceptions} total
            </span>
          }
        >
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={distribution}
                margin={{ top: 4, right: 18, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="rgba(148,163,184,0.05)"
                  horizontal={false}
                />
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={126}
                  tick={{ fontSize: 9, fill: "#94a3b8" }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                />
                <Bar dataKey="value" name="Exceptions" barSize={12} radius={[0, 3, 3, 0]}>
                  <LabelList
                    dataKey="value"
                    position="right"
                    style={{ fill: "#94a3b8", fontSize: 9 }}
                  />
                  {distribution.map((item, index) => (
                    <Cell
                      key={item.name}
                      fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          title="Resolution performance"
          description="Average time to resolve exceptions, by category"
          footer={
            resolved.length > 0
              ? `${resolved.length} resolved exceptions contribute to this metric.`
              : "No resolved exceptions yet. Resolve an exception to populate this chart."
          }
        >
          {resolution.length > 0 ? (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={resolution}
                  margin={{ top: 4, right: 34, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="rgba(148,163,184,0.05)"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 9, fill: "#64748b" }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value: number) => `${value}h`}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    width={126}
                    tick={{ fontSize: 9, fill: "#94a3b8" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    content={<ChartTooltip suffix="h" />}
                    cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  />
                  <Bar
                    dataKey="hours"
                    name="Avg. resolution"
                    barSize={12}
                    radius={[0, 3, 3, 0]}
                  >
                    <LabelList
                      dataKey="hours"
                      position="right"
                      formatter={(value: number) => `${value.toFixed(1)}h`}
                      style={{ fill: "#94a3b8", fontSize: 9 }}
                    />
                    {resolution.map((item, index) => (
                      <Cell
                        key={item.category}
                        fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-[230px] flex-col items-center justify-center text-center">
              <Activity className="mb-2 h-6 w-6 text-slate-600" />
              <p className="text-xs text-slate-400">No resolution history</p>
              <p className="mt-1 max-w-xs text-[10px] text-slate-600">
                Resolution time will be calculated automatically when exceptions
                are closed by a reviewer.
              </p>
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="Counterparty exposure"
          description="Unresolved financial exposure by counterparty"
          footer="Exposure is calculated from field differences and affected notional."
        >
          {exposure.length > 0 ? (
            <div className="space-y-3">
              {exposure.slice(0, 6).map((item) => (
                <div key={item.counterparty}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-300">
                        {item.counterparty}
                      </span>
                      <span className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[9px] text-slate-500">
                        {item.exceptions} exception
                        {item.exceptions === 1 ? "" : "s"}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] tabular-nums text-slate-300">
                      {formatUsdCompact(item.exposure)}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-accent-600/70 to-accent-400"
                      style={{
                        width: `${(item.exposure / maxExposure) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-[230px] flex-col items-center justify-center text-center">
              <CheckCircle2 className="mb-2 h-6 w-6 text-positive-400/60" />
              <p className="text-xs text-slate-400">No unresolved exposure</p>
              <p className="mt-1 text-[10px] text-slate-600">
                The exception queue is clear.
              </p>
            </div>
          )}
        </ChartCard>
      </div>

      <Card className="mt-4">
        <CardHeader className="items-center">
          <CardTitle>Performance by exception category</CardTitle>
          <span className="text-[10px] text-slate-500">
            {resolved.length} resolved · {unresolved.length} open
          </span>
        </CardHeader>
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr className="border-b border-white/[0.05] bg-white/[0.012] text-[9px] uppercase tracking-[0.12em] text-slate-600">
                <th className="px-5 py-2.5 font-semibold">Category</th>
                <th className="px-4 py-2.5 font-semibold">Total</th>
                <th className="px-4 py-2.5 font-semibold">Open</th>
                <th className="px-4 py-2.5 font-semibold">Resolved</th>
                <th className="px-4 py-2.5 font-semibold">Avg. resolution</th>
                <th className="px-5 py-2.5 text-right font-semibold">Share</th>
              </tr>
            </thead>
            <tbody>
              {distribution.map((item, index) => {
                const resolvedCategory = state.exceptions.filter(
                  (exception) =>
                    exception.category === item.name &&
                    exception.status === "resolved",
                ).length;
                const openCategory = state.exceptions.filter(
                  (exception) =>
                    exception.category === item.name &&
                    exception.status !== "resolved",
                ).length;
                const resolutionPoint = resolution.find(
                  (point) => point.category === item.name,
                );
                return (
                  <tr
                    key={item.name}
                    className="border-b border-white/[0.035]"
                  >
                    <td className="px-5 py-2.5">
                      <span className="flex items-center gap-2 text-[11px] text-slate-300">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor:
                              CATEGORY_COLORS[index % CATEGORY_COLORS.length],
                          }}
                        />
                        {item.name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-300">
                      {item.value}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-caution-400">
                      {openCategory}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-positive-400">
                      {resolvedCategory}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-400">
                      {resolutionPoint
                        ? `${resolutionPoint.hours.toFixed(1)}h`
                        : "—"}
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <span className="inline-flex items-center gap-2">
                        <span className="h-1 w-16 overflow-hidden rounded-full bg-white/[0.05]">
                          <span
                            className="block h-full rounded-full bg-accent-500/70"
                            style={{
                              width: `${(item.value / Math.max(1, totalExceptions)) * 100}%`,
                            }}
                          />
                        </span>
                        <span className="font-mono text-[9px] tabular-nums text-slate-500">
                          {((item.value / Math.max(1, totalExceptions)) * 100).toFixed(0)}%
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
        <p className="flex items-center gap-1.5">
          <Gauge className="h-3 w-3" /> All analytics are derived from the active
          in-memory and locally persisted demo dataset.
        </p>
        <span className={cn("font-mono", "text-slate-600")}>
          Generated {new Date().toLocaleTimeString("en-GB")}
        </span>
      </div>
    </div>
  );
}
