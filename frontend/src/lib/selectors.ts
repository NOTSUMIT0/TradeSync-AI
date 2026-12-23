import type {
  AppNotification,
  AppState,
  AuditEvent,
  AuditEventRead,
  BrokerConfirmation,
  ConfirmationView,
  DashboardKpis,
  DocumentDetail,
  DocumentFormat,
  DocumentRead,
  ExceptionCategory,
  ExceptionStatus,
  ExceptionView,
  ExtractedField,
  ExtractedRecordView,
  ExtractedTradeRecordRead,
  FieldComparison,
  InternalTrade,
  MatchResult,
  MatchResultRead,
  MatchStatus,
  RiskLevel,
  TradeRead,
} from "@/types";
import {
  EXCEPTION_CATEGORIES,
  getRiskLevel,
} from "@/lib/matching";
import {
  addDays,
  daysUntil,
  formatFieldValue,
  formatNumber,
  formatShortDate,
  isoDay,
  startOfDay,
  toNumber,
  toUsd,
} from "@/lib/utils";

const FIELD_LABELS: { label: string; key: keyof ExtractedTradeRecordRead }[] = [
  { label: "Trade Reference", key: "trade_reference" },
  { label: "Instrument", key: "instrument_name" },
  { label: "Ticker", key: "instrument_ticker" },
  { label: "ISIN", key: "instrument_isin" },
  { label: "Counterparty", key: "counterparty_name" },
  { label: "Quantity", key: "quantity" },
  { label: "Price", key: "price" },
  { label: "Currency", key: "currency" },
  { label: "Trade Date", key: "trade_date" },
  { label: "Settlement Date", key: "settlement_date" },
  { label: "Transaction Type", key: "transaction_type" },
];

export function toInternalTrade(trade: TradeRead): InternalTrade {
  return {
    id: trade.id,
    tradeId: trade.trade_reference,
    instrument: {
      name: trade.instrument_name,
      ticker: trade.instrument_ticker,
      isin: trade.instrument_isin ?? "",
      assetClass: trade.asset_class ?? "Equity",
    },
    counterparty: trade.counterparty.name,
    counterpartyRisk: trade.counterparty.risk_classification,
    quantity: toNumber(trade.quantity),
    price: toNumber(trade.price),
    currency: trade.currency,
    tradeDate: trade.trade_date,
    settlementDate: trade.settlement_date,
    transactionType: trade.transaction_type,
    desk: trade.desk ?? "—",
    trader: trade.trader ?? "—",
    createdAt: trade.created_at,
    updatedAt: trade.updated_at,
    status: trade.status,
  };
}

export function getRecordDocument(
  state: AppState,
  documentId: string,
): DocumentRead | null {
  return (
    state.documents.find((document) => document.id === documentId) ??
    state.documentDetails[documentId] ??
    null
  );
}

export function toExtractedRecordView(
  record: ExtractedTradeRecordRead,
  state?: AppState,
): ExtractedRecordView {
  const document = state ? getRecordDocument(state, record.document_id) : null;
  const overallConfidence = toNumber(record.confidence, 0);
  const confidences = record.field_confidences ?? {};
  const fields: ExtractedField[] = FIELD_LABELS.map(({ label, key }) => {
    const rawValue = record[key];
    const confidenceValue =
      confidences[key as string] ?? confidences[label] ?? overallConfidence;
    return {
      label,
      value:
        rawValue === null || rawValue === undefined || rawValue === ""
          ? "Not extracted"
          : String(rawValue),
      confidence: toNumber(confidenceValue, overallConfidence),
    };
  });

  return {
    id: record.id,
    documentId: record.document_id,
    document,
    tradeReference: record.trade_reference ?? "",
    instrumentName: record.instrument_name ?? "",
    instrumentTicker: record.instrument_ticker ?? "",
    instrumentIsin: record.instrument_isin ?? "",
    assetClass: record.asset_class ?? "",
    counterpartyName: record.counterparty_name ?? "",
    quantity:
      record.quantity === null || record.quantity === undefined
        ? null
        : toNumber(record.quantity),
    price:
      record.price === null || record.price === undefined
        ? null
        : toNumber(record.price),
    currency: record.currency ?? "",
    tradeDate: record.trade_date ?? "",
    settlementDate: record.settlement_date ?? "",
    transactionType: record.transaction_type ?? "",
    confidence: overallConfidence,
    status: record.status,
    fields,
    missingFields: record.missing_fields ?? [],
    validationErrors: record.validation_errors ?? [],
    issues: record.issues ?? [],
    createdAt: record.created_at,
    updatedAt: record.updated_at,
    raw: record,
  };
}

function comparisonField(field: {
  field: string;
  internal_value?: unknown;
  extracted_value?: unknown;
  status: FieldComparison["status"];
  difference?: string | null;
  method?: string;
  score?: number;
}): FieldComparison {
  return {
    field: field.field,
    internal: formatFieldValue(field.internal_value),
    broker: formatFieldValue(field.extracted_value),
    status: field.status,
    difference: field.difference ?? undefined,
    method: field.method,
    score: field.score,
  };
}

export function toMatchResult(match: MatchResultRead): MatchResult {
  return {
    id: match.id,
    internalTradeId: match.internal_trade_id,
    extractedRecordId: match.extracted_record_id,
    exceptionId: match.exception_id,
    fields: (match.fields ?? []).map(comparisonField),
    confidence: toNumber(match.confidence, 0),
    status: match.status,
    category: match.category,
    discrepancies: (match.discrepancies ?? []).map(comparisonField),
    missingFields: (match.missing_fields ?? []).map(comparisonField),
    exposureUsd: toNumber(match.exposure_usd, 0),
    exposureAmount:
      match.exposure_amount === null || match.exposure_amount === undefined
        ? null
        : toNumber(match.exposure_amount),
    exposureCurrency: match.exposure_currency,
    selectionReason: match.selection_reason,
    tolerances: match.tolerances ?? {},
  };
}

export function toBrokerConfirmation(
  record: ExtractedTradeRecordRead,
  state: AppState,
  match?: MatchResultRead | null,
): BrokerConfirmation {
  const view = toExtractedRecordView(record, state);
  const document = view.document;
  const matchResult =
    match ??
    state.matchResults.find((item) => item.extracted_record_id === record.id) ??
    null;
  const confidence = toNumber(record.confidence, 0);
  return {
    id: record.id,
    confirmationRef:
      record.trade_reference ?? document?.file_name ?? `EXT-${record.id.slice(0, 8)}`,
    internalTradeId:
      matchResult?.internal_trade_id ?? null,
    tradeId: record.trade_reference ?? "",
    instrument: {
      name: record.instrument_name ?? "",
      ticker: record.instrument_ticker ?? "",
      isin: record.instrument_isin ?? "",
      assetClass: record.asset_class ?? "",
    },
    counterparty: record.counterparty_name ?? "",
    quantity: view.quantity ?? 0,
    price: view.price ?? 0,
    currency: record.currency ?? "",
    tradeDate: record.trade_date ?? "",
    settlementDate: record.settlement_date ?? "",
    transactionType: (record.transaction_type as "Buy" | "Sell") ?? "Buy",
    receivedAt: record.created_at,
    document: {
      fileName: document?.file_name ?? "Unknown document",
      format: (document?.format ?? "TXT") as DocumentFormat,
      sizeKb: Math.max(1, Math.round((document?.size_bytes ?? 0) / 1024)),
      pages: document?.page_count ?? 1,
      extractionConfidence: Math.round(
        toNumber(document?.extraction_confidence, confidence),
      ),
    },
    documentId: record.document_id,
    extractedRecordId: record.id,
    matchResultId: matchResult?.id ?? null,
    extractionStatus: record.status,
    matchCategory: matchResult?.category ?? null,
    matchStatus: matchResult?.status ?? null,
    confidence,
  };
}

export function getExtractedRecordViews(state: AppState): ExtractedRecordView[] {
  return state.extractedRecords
    .map((record) => toExtractedRecordView(record, state))
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
}

export function getExtractedRecordById(
  state: AppState,
  recordId: string,
): ExtractedRecordView | undefined {
  const record = state.extractedRecords.find((item) => item.id === recordId);
  return record ? toExtractedRecordView(record, state) : undefined;
}

export function getExceptionViews(state: AppState): ExceptionView[] {
  return state.exceptions
    .map((exception) => {
      const matchRaw = state.matchResults.find(
        (item) => item.id === exception.match_result_id,
      );
      const recordRaw = state.extractedRecords.find(
        (item) => item.id === exception.extracted_record_id,
      );
      const tradeRaw =
        state.trades.find((item) => item.id === exception.internal_trade_id) ??
        null;
      const internalTrade = tradeRaw ? toInternalTrade(tradeRaw) : null;
      const extractedRecord = recordRaw
        ? toExtractedRecordView(recordRaw, state)
        : null;
      const confirmation = recordRaw
        ? toBrokerConfirmation(recordRaw, state, matchRaw ?? null)
        : null;
      const match: MatchResult = matchRaw
        ? toMatchResult(matchRaw)
        : {
            id: exception.match_result_id,
            internalTradeId: exception.internal_trade_id,
            extractedRecordId: exception.extracted_record_id,
            exceptionId: exception.id,
            fields: [],
            confidence: 0,
            status: "exception",
            category: "Unmatched",
            discrepancies: [],
            missingFields: [],
            exposureUsd: toNumber(exception.exposure_usd, 0),
            exposureAmount: null,
            exposureCurrency: null,
            selectionReason: "Exception detail loaded without a match result record.",
            tolerances: {},
          };
      const settlementDeadline =
        internalTrade?.settlementDate ||
        extractedRecord?.settlementDate ||
        exception.created_at.slice(0, 10);

      return {
        id: exception.id,
        tradeId: exception.internal_trade_id,
        confirmationId:
          exception.extracted_record_id ?? recordRaw?.id ?? null,
        category: exception.category,
        riskScore: exception.risk_score,
        assignedReviewer: exception.assigned_to_name,
        status: exception.status,
        createdAt: exception.created_at,
        updatedAt: exception.updated_at,
        resolvedAt: exception.resolved_at ?? undefined,
        resolution: exception.resolution_note ?? undefined,
        matchResultId: exception.match_result_id,
        extractedRecordId: exception.extracted_record_id,
        internalTrade,
        tradeRaw,
        tradeReference:
          tradeRaw?.trade_reference ?? extractedRecord?.tradeReference ?? null,
        counterpartyName:
          internalTrade?.counterparty ||
          extractedRecord?.counterpartyName ||
          "Unmatched confirmation",
        confirmation,
        extractedRecord,
        match,
        riskLevel: exception.risk_level,
        priority: exception.priority,
        settlementDeadline,
        exposureUsd: toNumber(exception.exposure_usd, 0),
        riskReason: exception.risk_reason,
        assignedToId: exception.assigned_to_id,
        approvalStatus: exception.approval_status,
        approvedById: exception.approved_by_id,
        approvedByName: exception.approved_by_name,
        approvedAt: exception.approved_at,
        approvalNote: exception.approval_note,
        resolutionAction: exception.resolution_action,
        resolvedByName: exception.resolved_by_name,
        explanation: exception.explanation ?? null,
        explanationGeneratedAt: exception.explanation_generated_at ?? null,
      };
    })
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

export interface TradeRow {
  internalTrade: InternalTrade;
  tradeRaw: TradeRead;
  confirmation?: BrokerConfirmation;
  match?: MatchResult;
  status: MatchStatus;
  confidence: number | null;
  valueUsd: number;
}

function latestMatchForTrade(
  state: AppState,
  tradeId: string,
): MatchResultRead | undefined {
  return state.matchResults
    .filter((match) => match.internal_trade_id === tradeId)
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )[0];
}

export function getTradeRows(state: AppState): TradeRow[] {
  return state.trades
    .map((tradeRaw) => {
      const internalTrade = toInternalTrade(tradeRaw);
      const matchRaw = latestMatchForTrade(state, tradeRaw.id);
      const match = matchRaw ? toMatchResult(matchRaw) : undefined;
      const recordRaw = matchRaw
        ? state.extractedRecords.find(
            (record) => record.id === matchRaw.extracted_record_id,
          )
        : undefined;
      const confirmation = recordRaw
        ? toBrokerConfirmation(recordRaw, state, matchRaw)
        : undefined;
      const status: MatchStatus = match
        ? match.status
        : tradeRaw.status === "exception"
          ? "exception"
          : "pending";
      return {
        internalTrade,
        tradeRaw,
        confirmation,
        match,
        status,
        confidence: match?.confidence ?? null,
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
  return state.extractedRecords
    .filter((record) => {
      const match = state.matchResults.find(
        (item) => item.extracted_record_id === record.id,
      );
      return match ? match.internal_trade_id === null : false;
    })
    .map((record) => toBrokerConfirmation(record, state))
    .sort(
      (a, b) =>
        new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
    );
}

export function getUnmatchedExtractedRecords(
  state: AppState,
): ExtractedRecordView[] {
  const matchedIds = new Set(
    state.matchResults.map((item) => item.extracted_record_id),
  );
  return state.extractedRecords
    .filter((record) => !matchedIds.has(record.id))
    .map((record) => toExtractedRecordView(record, state));
}

export function getConfirmationViews(state: AppState): ConfirmationView[] {
  return state.confirmations
    .map((confirmation) => {
      const tradeRaw = state.trades.find(
        (trade) => trade.id === confirmation.trade_id,
      );
      if (!tradeRaw) return null;
      const trade = toInternalTrade(tradeRaw);
      const matchRaw =
        state.matchResults.find(
          (item) => item.id === confirmation.match_result_id,
        ) ??
        state.matchResults.find(
          (item) =>
            item.internal_trade_id === confirmation.trade_id &&
            item.status === "matched",
        ) ??
        null;
      const match = matchRaw ? toMatchResult(matchRaw) : null;
      const recordRaw = matchRaw
        ? state.extractedRecords.find(
            (record) => record.id === matchRaw.extracted_record_id,
          )
        : undefined;
      const sourceConfirmation = recordRaw
        ? toBrokerConfirmation(recordRaw, state, matchRaw)
        : null;
      const lastApprovedHistory = [...(confirmation.history ?? [])]
        .reverse()
        .find((entry) => entry.status === "approved");
      const lastGeneratedHistory = [...(confirmation.history ?? [])]
        .reverse()
        .find((entry) => entry.status === "generated");
      const approvedUser = state.users.find(
        (user) => user.id === confirmation.approved_by_id,
      );
      const generatedUser = state.users.find(
        (user) => user.id === confirmation.generated_by_id,
      );

      return {
        id: confirmation.id,
        tradeId: confirmation.trade_id,
        matchResultId: confirmation.match_result_id,
        status: confirmation.status,
        confirmationReference: confirmation.confirmation_reference,
        content: confirmation.content,
        approvedBy:
          approvedUser?.full_name ??
          lastApprovedHistory?.by ??
          (confirmation.approved_by_id ? "Approver" : null),
        approvedById: confirmation.approved_by_id,
        approvedAt: confirmation.approved_at,
        generatedBy:
          generatedUser?.full_name ??
          lastGeneratedHistory?.by ??
          (confirmation.generated_by_id ? "Reviewer" : null),
        generatedById: confirmation.generated_by_id,
        generatedAt: confirmation.generated_at,
        history: confirmation.history ?? [],
        createdAt: confirmation.created_at,
        updatedAt: confirmation.updated_at,
        trade,
        tradeRaw,
        confirmation: sourceConfirmation,
        match,
      };
    })
    .filter((item): item is ConfirmationView => item !== null)
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
}

export function getKpis(state: AppState): DashboardKpis {
  const overview = state.analytics?.overview;
  if (overview) {
    return {
      totalProcessed: overview.total_internal_trades,
      matched: overview.matched_count,
      unmatched: Math.max(
        0,
        overview.total_match_results - overview.matched_count,
      ),
      pendingExceptions: overview.pending_exceptions,
      matchRate: overview.match_rate,
      highRisk: overview.high_risk_exceptions,
      resolvedExceptions: overview.resolved_exceptions,
      averageResolutionHours: overview.average_resolution_hours,
    };
  }

  const totalMatchResults = state.matchResults.length;
  const matched = state.matchResults.filter(
    (item) => item.status === "matched",
  ).length;
  const unresolved = state.exceptions.filter(
    (item) => item.status !== "resolved",
  );
  const resolved = state.exceptions.filter(
    (item) => item.status === "resolved" && item.resolved_at,
  );
  const resolutionHours = resolved
    .map(
      (item) =>
        (new Date(item.resolved_at as string).getTime() -
          new Date(item.created_at).getTime()) /
        3600000,
    )
    .filter((hours) => hours > 0 && hours < 24 * 30);
  return {
    totalProcessed: state.trades.length,
    matched,
    unmatched: Math.max(0, totalMatchResults - matched),
    pendingExceptions: unresolved.length,
    matchRate: totalMatchResults === 0 ? 0 : (matched / totalMatchResults) * 100,
    highRisk: unresolved.filter(
      (item) => item.risk_level === "high" || item.risk_level === "critical",
    ).length,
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
  const points: VolumePoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const key = isoDay(date);
    const documents = state.documents.filter(
      (document) => isoDay(new Date(document.created_at)) === key,
    );
    const matches = state.matchResults.filter(
      (match) => isoDay(new Date(match.created_at)) === key,
    );
    const matched = matches.filter((match) => match.status === "matched").length;
    const exceptions = matches.filter(
      (match) => match.status === "exception",
    ).length;
    points.push({
      date: key,
      label: formatShortDate(date.toISOString()),
      volume: documents.length + matches.length > 0 ? Math.max(documents.length, matches.length) : 0,
      matched,
      exceptions,
      pending: Math.max(0, documents.length - matched - exceptions),
    });
  }
  return points;
}

export function getWeeklyVolume(state: AppState, weeks = 6): VolumePoint[] {
  const today = startOfDay(new Date());
  const points: VolumePoint[] = [];
  for (let offset = weeks - 1; offset >= 0; offset -= 1) {
    const end = addDays(today, -offset * 7);
    const start = addDays(end, -6);
    const between = (iso: string) => {
      const day = startOfDay(new Date(iso));
      return day >= start && day <= end;
    };
    const documents = state.documents.filter((item) => between(item.created_at));
    const matches = state.matchResults.filter((item) => between(item.created_at));
    const matched = matches.filter((item) => item.status === "matched").length;
    const exceptions = matches.filter((item) => item.status === "exception").length;
    points.push({
      date: isoDay(start),
      label: formatShortDate(start.toISOString()),
      volume: Math.max(documents.length, matches.length),
      matched,
      exceptions,
      pending: Math.max(0, documents.length - matched - exceptions),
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
  const matched = state.matchResults.filter(
    (item) => item.status === "matched",
  ).length;
  const exceptions = state.matchResults.filter(
    (item) => item.status === "exception",
  ).length;
  const withinTolerance = state.matchResults.filter(
    (item) =>
      item.status === "matched" &&
      (item.category === "Tolerance Match" || item.category === "Partial Match"),
  ).length;
  const associated = new Set(
    state.matchResults
      .map((item) => item.internal_trade_id)
      .filter((value): value is string => Boolean(value)),
  );
  const pending = state.trades.filter(
    (trade) => !associated.has(trade.id),
  ).length;
  return [
    { name: "Matched", value: matched, color: "#34d399" },
    { name: "Exceptions", value: exceptions, color: "#fb7185" },
    { name: "Within tolerance", value: withinTolerance, color: "#fbbf24" },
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
  })).filter((item) => includeResolved || item.value > 0);
}

export function getRiskDistribution(state: AppState): DistributionPoint[] {
  const levels: RiskLevel[] = ["critical", "high", "medium", "low"];
  const unresolved = state.exceptions.filter(
    (exception) => exception.status !== "resolved",
  );
  return levels.map((level) => ({
    name: level,
    value: unresolved.filter((exception) => exception.risk_level === level)
      .length,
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
        exception.resolved_at,
    );
    const durations = resolved
      .map(
        (exception) =>
          (new Date(exception.resolved_at as string).getTime() -
            new Date(exception.created_at).getTime()) /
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
  const points: { label: string; rate: number }[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const end = addDays(today, -offset);
    const processed = state.matchResults.filter(
      (match) => startOfDay(new Date(match.created_at)) <= end,
    );
    const matched = processed.filter(
      (match) => match.status === "matched",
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
  const analyticsRows = state.analytics?.exceptions.by_counterparty;
  if (analyticsRows && analyticsRows.length > 0) {
    return analyticsRows.map((row) => ({
      counterparty: row.counterparty,
      exposure: toNumber(row.exposure_usd, 0),
      exceptions: row.open_exceptions,
    }));
  }
  const map = new Map<string, { exposure: number; exceptions: number }>();
  getExceptionViews(state)
    .filter((exception) => exception.status !== "resolved")
    .forEach((exception) => {
      const key = exception.counterpartyName;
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
  const unresolved = state.exceptions.filter(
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
      const trade = exception.internal_trade_id
        ? state.trades.find((item) => item.id === exception.internal_trade_id)
        : undefined;
      const record = exception.extracted_record_id
        ? state.extractedRecords.find(
            (item) => item.id === exception.extracted_record_id,
          )
        : undefined;
      const deadline =
        trade?.settlement_date ||
        record?.settlement_date ||
        exception.created_at.slice(0, 10);
      const days = daysUntil(deadline);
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
  status: DocumentRead["status"];
  confidence: number;
  sizeKb: number;
  confirmationRef?: string;
  linkedTradeId?: string | null;
  source: "broker" | "upload";
  document: DocumentRead;
  detail: DocumentDetail | null;
  extractedRecords: ExtractedRecordView[];
  matchResults: MatchResult[];
  pageCount: number | null;
  ocrApplied: boolean;
  errorMessage: string | null;
  uploadedById: string | null;
}

export function getDocumentRows(state: AppState): DocumentRow[] {
  return state.documents
    .map((document) => {
      const detail = state.documentDetails[document.id] ?? null;
      const records = detail?.extracted_records ?? [];
      const matchRaws = detail?.match_results ?? [];
      const recordViews = records.map((record) =>
        toExtractedRecordView(record, state),
      );
      const matchResults = matchRaws.map(toMatchResult);
      const linkedTradeId =
        matchRaws.find((match) => match.internal_trade_id)?.internal_trade_id ??
        null;
      const linkedTrade = linkedTradeId
        ? state.trades.find((trade) => trade.id === linkedTradeId)
        : undefined;
      const firstRecord = recordViews[0];
      const averageRecordConfidence =
        recordViews.length === 0
          ? 0
          : recordViews.reduce((total, record) => total + record.confidence, 0) /
            recordViews.length;
      const confidence = Math.round(
        toNumber(
          document.extraction_confidence,
          averageRecordConfidence,
        ),
      );
      return {
        id: document.id,
        fileName: document.file_name,
        format: document.format,
        category: document.category ?? "Broker confirmation",
        counterparty:
          linkedTrade?.counterparty.name ||
          firstRecord?.counterpartyName ||
          "Unidentified counterparty",
        receivedAt: document.created_at,
        status: document.status,
        confidence,
        sizeKb: Math.max(1, Math.round(document.size_bytes / 1024)),
        confirmationRef:
          firstRecord?.tradeReference || document.file_name,
        linkedTradeId,
        source: (matchRaws.length > 0 ? "broker" : "upload") as DocumentRow["source"],
        document,
        detail,
        extractedRecords: recordViews,
        matchResults,
        pageCount: document.page_count,
        ocrApplied: document.ocr_applied,
        errorMessage: document.error_message,
        uploadedById: document.uploaded_by_id,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
    );
}

export function toAuditEvent(event: AuditEventRead): AuditEvent {
  return {
    id: event.id,
    timestamp: event.timestamp,
    actor: event.actor_name,
    actorId: event.actor_id,
    actorType: event.actor_type,
    tradeId: event.trade_reference,
    tradeUuid: event.trade_id,
    entityType: event.entity_type,
    entityId: event.entity_id,
    eventType: event.event_type,
    description: event.description,
    previousStatus: event.previous_status,
    newStatus: event.new_status,
    metadata: event.metadata_json,
  };
}

export function buildNotifications(state: AppState): AppNotification[] {
  const read = new Set(state.readNotificationIds);
  const notifications: AppNotification[] = [];
  state.exceptions
    .filter((exception) => exception.status !== "resolved")
    .forEach((exception) => {
      const type =
        exception.risk_level === "critical" || exception.risk_level === "high"
          ? "critical"
          : exception.status === "escalated"
            ? "critical"
            : "warning";
      notifications.push({
        id: `exception-${exception.id}-${exception.status}`,
        title:
          exception.status === "escalated"
            ? "Exception escalated"
            : exception.assigned_to_name
              ? "Exception in review"
              : "New exception requires review",
        description: `${exception.category} · Risk ${exception.risk_score}/100 · Exposure $${formatNumber(
          toNumber(exception.exposure_usd, 0),
        )}`,
        type,
        createdAt: exception.updated_at,
        read: read.has(`exception-${exception.id}-${exception.status}`),
        link: `/exceptions/${exception.id}`,
      });
    });
  state.confirmations
    .filter((confirmation) => confirmation.status === "pending_approval")
    .forEach((confirmation) => {
      const trade = state.trades.find(
        (item) => item.id === confirmation.trade_id,
      );
      const id = `confirmation-approval-${confirmation.id}`;
      notifications.push({
        id,
        title: "Confirmation awaiting approval",
        description: `Matched confirmation for ${trade?.trade_reference ?? confirmation.trade_id} is pending approver review.`,
        type: "warning",
        createdAt: confirmation.created_at,
        read: read.has(id),
        link: "/confirmations",
      });
    });
  state.documents
    .filter((document) => document.status === "failed")
    .forEach((document) => {
      const id = `document-failed-${document.id}`;
      notifications.push({
        id,
        title: "Document processing failed",
        description:
          document.error_message ||
          `${document.file_name} could not be processed.`,
        type: "critical",
        createdAt: document.updated_at,
        read: read.has(id),
        link: "/documents",
      });
    });
  return notifications.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function getErrorCountByStatus(
  exceptions: ExceptionView[],
  status: ExceptionStatus,
): number {
  return exceptions.filter((exception) => exception.status === status).length;
}

export function getExceptionViewsByIds(
  state: AppState,
  ids: string[],
): ExceptionView[] {
  const set = new Set(ids);
  return getExceptionViews(state).filter((item) => set.has(item.id));
}

export function riskLevelFromScore(
  state: AppState,
  score: number,
): RiskLevel {
  return getRiskLevel(score, state.settings.riskThresholds);
}

export function useRiskGradient(level: RiskLevel): string {
  switch (level) {
    case "critical":
      return "bg-critical-500/70";
    case "high":
      return "bg-critical-500/40";
    case "medium":
      return "bg-caution-500/50";
    default:
      return "bg-positive-500/50";
  }
}
