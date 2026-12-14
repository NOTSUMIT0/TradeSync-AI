import type {
  AppState,
  BrokerConfirmation,
  ConfirmationState,
  ConfirmationView,
  DashboardKpis,
  DocumentFormat,
  ExceptionCategory,
  ExceptionView,
  InternalTrade,
  MatchResult,
  MatchStatus,
  RiskLevel,
} from "@/types";
import {
  compareTrade,
  deriveCategory,
  EXCEPTION_CATEGORIES,
  getPriority,
  getRiskLevel,
} from "@/lib/matching";
import {
  addDays,
  daysUntil,
  formatShortDate,
  isoDay,
  startOfDay,
  toUsd,
} from "@/lib/utils";

export interface TradeRow {
  internalTrade: InternalTrade;
  confirmation?: BrokerConfirmation;
  match?: MatchResult;
  status: MatchStatus;
  confidence: number | null;
  valueUsd: number;
}

export function getMatchedPairs(state: AppState): {
  internal: InternalTrade;
  confirmation: BrokerConfirmation;
  match: MatchResult;
}[] {
  return state.brokerConfirmations
    .filter((confirmation) => confirmation.internalTradeId)
    .map((confirmation) => {
      const internal = state.internalTrades.find(
        (trade) => trade.id === confirmation.internalTradeId,
      );
      if (!internal) return null;
      return {
        internal,
        confirmation,
        match: compareTrade(
          internal,
          confirmation,
          state.settings.tolerances,
        ),
      };
    })
    .filter(
      (
        item,
      ): item is {
        internal: InternalTrade;
        confirmation: BrokerConfirmation;
        match: MatchResult;
      } => item !== null,
    );
}

export function getTradeRows(state: AppState): TradeRow[] {
  return state.internalTrades
    .map((internalTrade) => {
      const pair = getMatchedPairs(state).find(
        (item) => item.internal.id === internalTrade.id,
      );
      return {
        internalTrade,
        confirmation: pair?.confirmation,
        match: pair?.match,
        status: pair ? pair.match.status : ("pending" as MatchStatus),
        confidence: pair?.match.confidence ?? null,
        valueUsd: toUsd(
          internalTrade.quantity * internalTrade.price,
          internalTrade.currency,
        ),
      };
    })
    .sort(
      (a, b) =>
        new Date(b.internalTrade.tradeDate).getTime() -
        new Date(a.internalTrade.tradeDate).getTime(),
    );
}

export function getTradeRow(
  state: AppState,
  tradeId: string,
): TradeRow | undefined {
  return getTradeRows(state).find(
    (row) =>
      row.internalTrade.id === tradeId ||
      row.internalTrade.tradeId === tradeId,
  );
}

export function getUnmatchedConfirmations(
  state: AppState,
): BrokerConfirmation[] {
  return state.brokerConfirmations.filter(
    (confirmation) => !confirmation.internalTradeId,
  );
}

export function getExceptionViews(state: AppState): ExceptionView[] {
  return state.exceptions
    .map((exception) => {
      const internalTrade = state.internalTrades.find(
        (trade) => trade.id === exception.tradeId,
      );
      const confirmation = state.brokerConfirmations.find(
        (item) => item.id === exception.confirmationId,
      );
      if (!internalTrade || !confirmation) return null;
      const match = compareTrade(
        internalTrade,
        confirmation,
        state.settings.tolerances,
      );
      const riskLevel = getRiskLevel(
        exception.riskScore,
        state.settings.riskThresholds,
      );
      return {
        ...exception,
        internalTrade,
        confirmation,
        match,
        riskLevel,
        priority: getPriority(riskLevel),
        settlementDeadline: internalTrade.settlementDate,
        exposureUsd: match.exposureUsd,
      };
    })
    .filter((item): item is ExceptionView => item !== null)
    .sort((a, b) => b.riskScore - a.riskScore);
}

export function getExceptionById(
  state: AppState,
  exceptionId: string,
): ExceptionView | undefined {
  return getExceptionViews(state).find(
    (exception) => exception.id === exceptionId,
  );
}

export function getConfirmationViews(state: AppState): ConfirmationView[] {
  const pairs = getMatchedPairs(state).filter(
    (pair) => pair.match.status === "matched",
  );
  return pairs
    .map((pair) => {
      const stored = state.confirmationStates[pair.internal.id];
      const fallback: ConfirmationState = {
        tradeId: pair.internal.id,
        status: "pending_approval",
        history: [
          {
            status: "pending_approval",
            at: pair.internal.createdAt,
            by: "system",
            note: "Trade matched; awaiting confirmation approval.",
          },
        ],
      };
      const confirmation = stored ?? fallback;
      return {
        ...confirmation,
        trade: pair.internal,
        confirmation: pair.confirmation,
        match: pair.match,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.trade.tradeDate).getTime() -
        new Date(a.trade.tradeDate).getTime(),
    );
}

export function getKpis(state: AppState): DashboardKpis {
  const pairs = getMatchedPairs(state);
  const matched = pairs.filter((pair) => pair.match.status === "matched").length;
  const exceptionTrades = pairs.filter(
    (pair) => pair.match.status === "exception",
  ).length;
  const orphanConfirmations = getUnmatchedConfirmations(state).length;
  const unresolvedExceptions = state.exceptions.filter(
    (exception) => exception.status !== "resolved",
  );
  const highRisk = unresolvedExceptions.filter((exception) => {
    const level = getRiskLevel(
      exception.riskScore,
      state.settings.riskThresholds,
    );
    return level === "high" || level === "critical";
  }).length;
  const resolved = state.exceptions.filter(
    (exception) => exception.status === "resolved" && exception.resolvedAt,
  );
  const resolutionHours = resolved
    .map(
      (exception) =>
        (new Date(exception.resolvedAt!).getTime() -
          new Date(exception.createdAt).getTime()) /
        3600000,
    )
    .filter((hours) => hours > 0 && hours < 24 * 30);
  const denominator = matched + exceptionTrades + orphanConfirmations;
  return {
    totalProcessed: state.internalTrades.length,
    matched,
    unmatched: state.internalTrades.length - matched + orphanConfirmations,
    pendingExceptions: unresolvedExceptions.length,
    matchRate: denominator === 0 ? 0 : (matched / denominator) * 100,
    highRisk,
    resolvedExceptions: resolved.length,
    averageResolutionHours:
      resolutionHours.length === 0
        ? null
        : resolutionHours.reduce((total, item) => total + item, 0) /
          resolutionHours.length,
  };
}

export interface VolumePoint {
  date: string;
  label: string;
  volume: number;
  matched: number;
  exceptions: number;
  pending: number;
}

export function getVolumeSeries(state: AppState, days = 14): VolumePoint[] {
  const today = startOfDay(new Date());
  const pairs = getMatchedPairs(state);
  const points: VolumePoint[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const key = isoDay(date);
    const confirmations = state.brokerConfirmations.filter(
      (confirmation) => isoDay(new Date(confirmation.receivedAt)) === key,
    );
    const matched = confirmations.filter((confirmation) => {
      const pair = pairs.find(
        (item) => item.confirmation.id === confirmation.id,
      );
      return pair?.match.status === "matched";
    }).length;
    const exceptions = confirmations.filter((confirmation) => {
      const pair = pairs.find(
        (item) => item.confirmation.id === confirmation.id,
      );
      return pair?.match.status === "exception";
    }).length;
    points.push({
      date: key,
      label: formatShortDate(date.toISOString()),
      volume: confirmations.length,
      matched,
      exceptions,
      pending: Math.max(0, confirmations.length - matched - exceptions),
    });
  }
  return points;
}

export function getWeeklyVolume(state: AppState, weeks = 6): VolumePoint[] {
  const today = startOfDay(new Date());
  const pairs = getMatchedPairs(state);
  const points: VolumePoint[] = [];
  for (let offset = weeks - 1; offset >= 0; offset -= 1) {
    const end = addDays(today, -offset * 7);
    const start = addDays(end, -6);
    const confirmations = state.brokerConfirmations.filter((confirmation) => {
      const date = startOfDay(new Date(confirmation.receivedAt));
      return date >= start && date <= end;
    });
    const matched = confirmations.filter((confirmation) => {
      const pair = pairs.find((item) => item.confirmation.id === confirmation.id);
      return pair?.match.status === "matched";
    }).length;
    const exceptions = confirmations.filter((confirmation) => {
      const pair = pairs.find((item) => item.confirmation.id === confirmation.id);
      return pair?.match.status === "exception";
    }).length;
    points.push({
      date: isoDay(start),
      label: `${formatShortDate(start.toISOString())}`,
      volume: confirmations.length,
      matched,
      exceptions,
      pending: Math.max(0, confirmations.length - matched - exceptions),
    });
  }
  return points;
}

export interface MatchBreakdownPoint {
  name: string;
  value: number;
  color: string;
}

export function getMatchBreakdown(state: AppState): MatchBreakdownPoint[] {
  const pairs = getMatchedPairs(state);
  const matched = pairs.filter((pair) => pair.match.status === "matched").length;
  const exceptions = pairs.filter(
    (pair) => pair.match.status === "exception",
  ).length;
  const review = pairs.filter((pair) => pair.match.status === "review").length;
  const pending = state.internalTrades.filter(
    (trade) => !pairs.some((pair) => pair.internal.id === trade.id),
  ).length;
  return [
    { name: "Matched", value: matched, color: "#34d399" },
    { name: "Exceptions", value: exceptions, color: "#fb7185" },
    { name: "Within tolerance", value: review, color: "#fbbf24" },
    { name: "Awaiting confirmation", value: pending, color: "#64748b" },
  ].filter((item) => item.value > 0);
}

export interface DistributionPoint {
  name: string;
  value: number;
}

export function getExceptionDistribution(
  state: AppState,
  includeResolved = false,
): DistributionPoint[] {
  const items = includeResolved
    ? state.exceptions
    : state.exceptions.filter((item) => item.status !== "resolved");
  return EXCEPTION_CATEGORIES.map((category) => ({
    name: category,
    value: items.filter((item) => item.category === category).length,
  }));
}

export function getRiskDistribution(state: AppState): DistributionPoint[] {
  const levels: RiskLevel[] = ["critical", "high", "medium", "low"];
  const unresolved = state.exceptions.filter(
    (exception) => exception.status !== "resolved",
  );
  return levels.map((level) => ({
    name: level,
    value: unresolved.filter(
      (exception) =>
        getRiskLevel(exception.riskScore, state.settings.riskThresholds) ===
        level,
    ).length,
  }));
}

export interface ResolutionPoint {
  category: ExceptionCategory;
  hours: number;
  samples: number;
}

export function getResolutionByCategory(state: AppState): ResolutionPoint[] {
  return EXCEPTION_CATEGORIES.map((category) => {
    const resolved = state.exceptions.filter(
      (exception) =>
        exception.category === category &&
        exception.status === "resolved" &&
        exception.resolvedAt,
    );
    const durations = resolved
      .map(
        (exception) =>
          (new Date(exception.resolvedAt!).getTime() -
            new Date(exception.createdAt).getTime()) /
          3600000,
      )
      .filter((hours) => hours > 0 && hours < 24 * 30);
    return {
      category,
      hours:
        durations.length === 0
          ? 0
          : durations.reduce((total, item) => total + item, 0) /
            durations.length,
      samples: durations.length,
    };
  }).filter((point) => point.samples > 0);
}

export function getMatchRateTrend(state: AppState): {
  label: string;
  rate: number;
}[] {
  const today = startOfDay(new Date());
  const pairs = getMatchedPairs(state);
  const points: { label: string; rate: number }[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const end = addDays(today, -offset);
    const processed = pairs.filter(
      (pair) =>
        startOfDay(new Date(pair.confirmation.receivedAt)) <= end,
    );
    const matched = processed.filter(
      (pair) => pair.match.status === "matched",
    ).length;
    points.push({
      label: formatShortDate(end.toISOString()),
      rate: processed.length === 0 ? 0 : (matched / processed.length) * 100,
    });
  }
  return points;
}

export function getCounterpartyExposure(
  state: AppState,
): { counterparty: string; exposure: number; exceptions: number }[] {
  const map = new Map<string, { exposure: number; exceptions: number }>();
  getExceptionViews(state)
    .filter((exception) => exception.status !== "resolved")
    .forEach((exception) => {
      const key = exception.internalTrade.counterparty;
      const existing = map.get(key) ?? { exposure: 0, exceptions: 0 };
      map.set(key, {
        exposure: existing.exposure + exception.exposureUsd,
        exceptions: existing.exceptions + 1,
      });
    });
  return [...map.entries()]
    .map(([counterparty, value]) => ({ counterparty, ...value }))
    .sort((a, b) => b.exposure - a.exposure);
}

export function getSettlementBuckets(state: AppState): DistributionPoint[] {
  const unresolved = getExceptionViews(state).filter(
    (exception) => exception.status !== "resolved",
  );
  const buckets = [
    { name: "Overdue", min: -999, max: -1 },
    { name: "Today", min: 0, max: 0 },
    { name: "1–2 days", min: 1, max: 2 },
    { name: "3–5 days", min: 3, max: 5 },
    { name: "6+ days", min: 6, max: 999 },
  ];
  return buckets.map((bucket) => ({
    name: bucket.name,
    value: unresolved.filter((exception) => {
      const days = daysUntil(exception.settlementDeadline);
      return days >= bucket.min && days <= bucket.max;
    }).length,
  }));
}

export interface DocumentRow {
  id: string;
  fileName: string;
  format: DocumentFormat;
  category: string;
  counterparty: string;
  receivedAt: string;
  status: "processed" | "processing" | "failed";
  confidence: number;
  sizeKb: number;
  confirmationRef?: string;
  linkedTradeId?: string | null;
  source: "broker" | "upload";
}

export function getDocumentRows(state: AppState): DocumentRow[] {
  const brokerRows: DocumentRow[] = state.brokerConfirmations.map(
    (confirmation) => ({
      id: confirmation.id,
      fileName: confirmation.document.fileName,
      format: confirmation.document.format,
      category: "Broker confirmation",
      counterparty: confirmation.counterparty,
      receivedAt: confirmation.receivedAt,
      status: "processed",
      confidence: confirmation.document.extractionConfidence,
      sizeKb: confirmation.document.sizeKb,
      confirmationRef: confirmation.confirmationRef,
      linkedTradeId: confirmation.internalTradeId,
      source: "broker",
    }),
  );
  const uploadRows: DocumentRow[] = state.uploadedDocuments.map((document) => ({
    id: document.id,
    fileName: document.fileName,
    format: document.format,
    category: document.category,
    counterparty: state.settings.profile.team,
    receivedAt: document.uploadedAt,
    status: document.status,
    confidence: document.confidence,
    sizeKb: document.sizeKb,
    confirmationRef: undefined,
    linkedTradeId: null,
    source: "upload",
  }));
  return [...uploadRows, ...brokerRows].sort(
    (a, b) =>
      new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
  );
}

export function getExceptionCategoryForPair(
  state: AppState,
  confirmationId: string,
): ExceptionCategory | null {
  const exception = state.exceptions.find(
    (item) => item.confirmationId === confirmationId,
  );
  if (exception) return exception.category;
  const confirmation = state.brokerConfirmations.find(
    (item) => item.id === confirmationId,
  );
  if (!confirmation?.internalTradeId) return null;
  const internal = state.internalTrades.find(
    (trade) => trade.id === confirmation.internalTradeId,
  );
  if (!internal) return null;
  const match = compareTrade(internal, confirmation, state.settings.tolerances);
  return match.status === "exception" ? deriveCategory(match) : null;
}
