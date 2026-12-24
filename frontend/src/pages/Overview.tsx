import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock4,
  Cpu,
  Flame,
  Gauge,
  Layers3,
  ShieldAlert,
  Sparkles,
  UserRound,
} from "lucide-react";
import { useApp } from "@/store/AppStore";
import {
  getExceptionDistribution,
  getExceptionViews,
  getKpis,
  getMatchBreakdown,
  getMatchRateTrend,
  getRiskDistribution,
  getSettlementBuckets,
  getVolumeSeries,
} from "@/lib/selectors";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatUsdCompact,
  timeAgo,
} from "@/lib/utils";
import { PageHeader } from "@/components/common/PageHeader";
import { KpiCard } from "@/components/dashboard/KpiCard";
import {
  ChartCard,
  ChartLegend,
  ChartTooltip,
} from "@/components/dashboard/ChartCard";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DirectionBadge,
  ExceptionStatusBadge,
  PriorityBadge,
  RiskBadge,
} from "@/components/common/badges";
import { cn } from "@/lib/utils";
import { CATEGORY_COLORS, CHART, RISK_COLORS } from "@/lib/chartTheme";

export function OverviewPage() {
  const { state } = useApp();
  const navigate = useNavigate();

  const kpis = useMemo(() => getKpis(state), [state]);
  const volume = useMemo(() => getVolumeSeries(state), [state]);
  const breakdown = useMemo(() => getMatchBreakdown(state), [state]);
  const distribution = useMemo(() => getExceptionDistribution(state), [state]);
  const risk = useMemo(() => getRiskDistribution(state), [state]);
  const settlement = useMemo(() => getSettlementBuckets(state), [state]);
  const exceptions = useMemo(
    () =>
      getExceptionViews(state)
        .filter((exception) => exception.status !== "resolved")
        .slice(0, 5),
    [state],
  );
  const rateTrend = useMemo(() => getMatchRateTrend(state), [state]);
  const recent = state.auditLogs.slice(0, 7);

  const recentVolume = volume.slice(-7).reduce((sum, item) => sum + item.volume, 0);
  const previousVolume = volume
    .slice(0, 7)
    .reduce((sum, item) => sum + item.volume, 0);
  const volumeDelta = recentVolume - previousVolume;
  const rateDelta =
    rateTrend[rateTrend.length - 1].rate - rateTrend[0].rate;
  const unresolvedRisk = risk.reduce((sum, item) => sum + item.value, 0);
  const totalBreakdown = breakdown.reduce((sum, item) => sum + item.value, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Post-trade operations"
        title="Operations overview"
        description="Reconciliation posture across trade confirmations, matching outcomes and open exceptions, loaded from the TradeSync API."
        meta={
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1">
              <Clock4 className="h-3 w-3 text-slate-600" />
              {formatDate(new Date().toISOString())} · Cycle 09:30 GMT
            </span>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          compact
          label="Trades processed"
          value={formatNumber(kpis.totalProcessed)}
          icon={<Layers3 className="h-3.5 w-3.5" />}
          trend={{
            value: `${volumeDelta >= 0 ? "+" : ""}${formatNumber(volumeDelta)} docs`,
            direction: volumeDelta >= 0 ? "up" : "down",
          }}
          sub="vs prior 7d"
        />
        <KpiCard
          compact
          label="Successfully matched"
          value={formatNumber(kpis.matched)}
          icon={<CheckCircle2 className="h-3.5 w-3.5" />}
          tone="positive"
          trend={{ value: `${kpis.resolvedExceptions} exceptions closed`, direction: "flat" }}
        />
        <KpiCard
          compact
          label="Unmatched trades"
          value={formatNumber(kpis.unmatched)}
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          tone="warning"
          sub={`${state.confirmations.filter((item) => item.status === "pending_approval").length} awaiting approval`}
        />
        <KpiCard
          compact
          label="Pending exceptions"
          value={formatNumber(kpis.pendingExceptions)}
          icon={<ShieldAlert className="h-3.5 w-3.5" />}
          tone="danger"
          trend={{
            value: `${kpis.highRisk} high risk`,
            direction: "up",
            positive: false,
          }}
          onClick={() => navigate("/exceptions")}
        />
        <KpiCard
          compact
          label="Automated match rate"
          value={formatPercent(kpis.matchRate)}
          icon={<Gauge className="h-3.5 w-3.5" />}
          tone="accent"
          trend={{
            value: `${rateDelta >= 0 ? "+" : ""}${rateDelta.toFixed(1)}pp`,
            direction: rateDelta >= 0 ? "up" : "down",
          }}
          sub="across 14 days"
        />
        <KpiCard
          compact
          label="High-risk trades"
          value={formatNumber(kpis.highRisk)}
          icon={<Flame className="h-3.5 w-3.5" />}
          tone="danger"
          sub="escalation queue"
          onClick={() => navigate("/exceptions")}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <ChartCard
          compact
          title="Trade processing volume"
          description="Confirmations received and reconciled over the last 14 days"
          className="xl:col-span-2"
          actions={
            <ChartLegend
              items={[
                { label: "Processed", color: CHART.neutralStrong },
                { label: "Matched", color: CHART.success },
              ]}
            />
          }
          footer={`${recentVolume} documents processed in the last 7 days · ${previousVolume} in the prior period`}
        >
          <div className="h-[196px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={volume}
                margin={{ top: 8, right: 4, left: -22, bottom: 0 }}
              >
                <CartesianGrid
                  stroke={CHART.grid}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: CHART.axis }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9, fill: CHART.axis }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ stroke: CHART.cursorStroke }}
                />
                <Area
                  type="monotone"
                  dataKey="volume"
                  name="Processed"
                  stroke={CHART.neutralStrong}
                  strokeWidth={1.8}
                  fill={CHART.neutralStrong}
                  fillOpacity={0.08}
                />
                <Line
                  type="monotone"
                  dataKey="matched"
                  name="Matched"
                  stroke={CHART.success}
                  strokeWidth={1.5}
                  dot={false}
                  strokeDasharray="4 3"
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          compact
          title="Matching outcomes"
          description="Distribution of current reconciliation state"
          actions={
            <Link
              to="/trades"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-300 transition hover:text-slate-200"
            >
              Workspace <ArrowRight className="h-3 w-3" />
            </Link>
          }
        >
          <div className="relative mx-auto h-[140px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={breakdown}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={44}
                  outerRadius={60}
                  paddingAngle={3}
                  stroke="none"
                >
                  {breakdown.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-semibold tabular-nums text-white">
                {totalBreakdown}
              </span>
              <span className="text-[9px] uppercase tracking-wider text-slate-500">
                records
              </span>
            </div>
          </div>
          <div className="mt-2 space-y-1.5">
            {breakdown.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between text-[11px]"
              >
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name}
                </span>
                <span className="tabular-nums text-slate-200">
                  {item.value}
                  <span className="ml-1.5 text-slate-600">
                    {((item.value / Math.max(1, totalBreakdown)) * 100).toFixed(0)}%
                  </span>
                </span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <ChartCard
          compact
          title="Daily reconciliation activity"
          description="Automated outcomes by processing day"
          actions={
            <ChartLegend
              items={[
                { label: "Matched", color: CHART.success },
                { label: "Exceptions", color: CHART.critical },
                { label: "Pending", color: CHART.warning },
              ]}
            />
          }
        >
          <div className="h-[184px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={volume}
                margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
              >
                <CartesianGrid
                  stroke={CHART.grid}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: CHART.axis }}
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={28}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9, fill: CHART.axis }}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ fill: CHART.cursor }}
                />
                <Bar
                  dataKey="matched"
                  name="Matched"
                  stackId="a"
                  fill={CHART.success}
                  fillOpacity={0.8}
                  barSize={11}
                />
                <Bar
                  dataKey="exceptions"
                  name="Exceptions"
                  stackId="a"
                  fill={CHART.critical}
                  fillOpacity={0.85}
                  barSize={11}
                />
                <Bar
                  dataKey="pending"
                  name="Pending"
                  stackId="a"
                  fill={CHART.warning}
                  fillOpacity={0.6}
                  radius={[3, 3, 0, 0]}
                  barSize={11}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          compact
          title="Exception distribution"
          description="Open exceptions by category"
          actions={
            <Link
              to="/exceptions"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-300 transition hover:text-slate-200"
            >
              Queue <ArrowRight className="h-3 w-3" />
            </Link>
          }
        >
          <div className="h-[184px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                layout="vertical"
                data={distribution}
                margin={{ top: 4, right: 18, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  stroke={CHART.grid}
                  horizontal={false}
                />
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={124}
                  tick={{ fontSize: 9, fill: CHART.axisStrong }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  cursor={{ fill: CHART.cursor }}
                />
                <Bar dataKey="value" name="Exceptions" barSize={12} radius={[0, 3, 3, 0]}>
                  {distribution.map((item, index) => (
                    <Cell
                      key={item.name}
                      fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]}
                    />
                  ))}
                </Bar>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader className="items-center px-4 py-2.5">
            <div>
              <CardTitle>Priority exceptions</CardTitle>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Highest-risk unresolved trades, ranked by the risk engine
              </p>
            </div>
            <Link
              to="/exceptions"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-300 transition hover:text-slate-200"
            >
              Full queue <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="border-b border-white/[0.05] text-[9px] uppercase tracking-[0.12em] text-slate-600">
                  <th className="px-4 py-2 font-semibold">Trade</th>
                  <th className="px-3 py-2 font-semibold">Counterparty / instrument</th>
                  <th className="px-3 py-2 font-semibold">Value</th>
                  <th className="px-3 py-2 font-semibold">Discrepancy</th>
                  <th className="px-3 py-2 font-semibold">Risk</th>
                  <th className="px-3 py-2 font-semibold">Settlement</th>
                  <th className="px-4 py-2 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {exceptions.map((exception) => (
                  <tr
                    key={exception.id}
                    onClick={() => navigate(`/exceptions/${exception.id}`)}
                    className="group cursor-pointer border-b border-white/[0.035] transition hover:bg-white/[0.03]"
                  >
                    <td className="px-4 py-2">
                      <p className="font-mono text-[11px] text-slate-200">
                        {exception.internalTrade?.tradeId ??
                          exception.tradeReference ??
                          "Unmatched"}
                      </p>
                      <p className="mt-0.5 text-[9px] text-slate-600">
                        {exception.id}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {exception.internalTrade ? (
                          <DirectionBadge
                            side={exception.internalTrade.transactionType}
                          />
                        ) : null}
                        <div>
                          <p className="text-[11px] text-slate-300">
                            {exception.internalTrade?.counterparty ??
                              exception.counterpartyName}
                          </p>
                          <p className="text-[9px] text-slate-600">
                            {exception.internalTrade?.instrument.name ??
                              exception.extractedRecord?.instrumentName ??
                              "Unmatched confirmation"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-slate-300">
                      {exception.internalTrade
                        ? formatMoney(
                            exception.internalTrade.quantity *
                              exception.internalTrade.price,
                            exception.internalTrade.currency,
                            { compact: true },
                          )
                        : formatUsdCompact(exception.exposureUsd)}
                    </td>
                    <td className="px-3 py-2">
                      <p className="text-[11px] text-slate-300">
                        {exception.category}
                      </p>
                      <p className="mt-0.5 text-[9px] text-slate-600">
                        {exception.match.discrepancies.length} field
                        {exception.match.discrepancies.length === 1 ? "" : "s"}{" "}
                        · {exception.match.confidence}% confidence
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <PriorityBadge priority={exception.priority} />
                        <RiskBadge level={exception.riskLevel} showDot={false} />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-[10px] text-slate-400">
                      {formatShortDate(exception.settlementDeadline)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <ExceptionStatusBadge status={exception.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {exceptions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              No unresolved exceptions. The queue is clear.
            </div>
          ) : null}
        </Card>

        <div className="grid gap-3">
          <ChartCard
            compact
            title="Risk distribution"
            description="Unresolved exceptions by severity"
          >
            <div className="relative mx-auto h-[112px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={risk}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={36}
                    outerRadius={50}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {risk.map((item) => (
                      <Cell
                        key={item.name}
                        fill={RISK_COLORS[item.name] ?? CHART.neutral}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-semibold tabular-nums text-white">
                  {unresolvedRisk}
                </span>
                <span className="text-[8px] uppercase tracking-wider text-slate-500">
                  open
                </span>
              </div>
            </div>
            <div className="mt-1 grid grid-cols-2 gap-1.5">
              {risk.map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between rounded-md bg-white/[0.02] px-2 py-1.5 text-[10px]"
                >
                  <span className="flex items-center gap-1.5 capitalize text-slate-400">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: RISK_COLORS[item.name] ?? CHART.neutral,
                      }}
                    />
                    {item.name}
                  </span>
                  <span className="tabular-nums text-slate-200">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </ChartCard>

          <Card>
            <CardHeader className="px-4 py-2.5">
              <CardTitle>Settlement watch</CardTitle>
              <span className="text-[9px] uppercase tracking-wider text-slate-600">
                Unresolved
              </span>
            </CardHeader>
            <div className="space-y-2 px-4 py-2.5">
              {settlement.map((bucket) => {
                const max = Math.max(...settlement.map((item) => item.value), 1);
                return (
                  <div key={bucket.name}>
                    <div className="mb-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">{bucket.name}</span>
                      <span className="tabular-nums text-slate-300">
                        {bucket.value}
                      </span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          bucket.name === "Overdue" || bucket.name === "Today"
                            ? "bg-critical-400"
                            : bucket.name === "1–2 days"
                              ? "bg-caution-400"
                              : "bg-slate-400",
                        )}
                        style={{
                          width: `${(bucket.value / max) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-3 overflow-hidden">
        <CardHeader className="items-center px-4 py-2.5">
          <div>
            <CardTitle>Recent activity</CardTitle>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Latest system and reviewer events from the audit trail
            </p>
          </div>
          <Link
            to="/audit"
            className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-300 transition hover:text-slate-200"
          >
            Audit trail <ArrowRight className="h-3 w-3" />
          </Link>
        </CardHeader>
        <div className="divide-y divide-white/[0.035]">
          {recent.map((event) => (
            <div
              key={event.id}
              className="flex flex-wrap items-center gap-2.5 px-4 py-2 transition hover:bg-white/[0.02]"
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border",
                  event.actorType === "human"
                    ? "border-white/[0.1] bg-white/[0.04] text-slate-300"
                    : event.actorType === "ai"
                      ? "border-white/[0.1] bg-white/[0.05] text-slate-300"
                      : "border-white/[0.08] bg-white/[0.03] text-slate-400",
                )}
              >
                {event.actorType === "human" ? (
                  <UserRound className="h-3.5 w-3.5" />
                ) : event.actorType === "ai" ? (
                  <Sparkles className="h-3.5 w-3.5" />
                ) : (
                  <Cpu className="h-3.5 w-3.5" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-slate-200">
                  <span className="font-medium">{event.eventType}</span>
                  <span className="mx-1.5 text-slate-600">·</span>
                  <span className="text-slate-400">{event.description}</span>
                </p>
                <p className="mt-0.5 text-[9px] text-slate-600">
                  {event.actor} · {event.tradeId ?? "Platform"} ·{" "}
                  {timeAgo(event.timestamp)}
                </p>
              </div>
              <span className="font-mono text-[9px] text-slate-600">
                {event.id}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
