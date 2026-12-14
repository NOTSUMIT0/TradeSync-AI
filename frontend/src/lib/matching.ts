import type {
  BrokerConfirmation,
  ExceptionCategory,
  FieldComparison,
  FieldStatus,
  InternalTrade,
  MatchResult,
  Priority,
  RiskLevel,
  RiskThresholds,
  ToleranceSettings,
} from "@/types";
import { daysUntil, formatMoney, formatNumber, toUsd } from "@/lib/utils";

export const DEFAULT_TOLERANCES: ToleranceSettings = {
  pricePct: 0.1,
  quantityUnits: 0,
  settlementDays: 0,
};

const FIELD_PENALTY: Record<string, number> = {
  "Trade ID": 24,
  "Instrument / Security": 20,
  Counterparty: 18,
  Quantity: 22,
  Price: 20,
  "Trade Date": 14,
  "Settlement Date": 12,
  Currency: 16,
  "Transaction Type": 12,
};

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function textComparison(
  field: string,
  internalValue: string,
  brokerValue: string,
): FieldComparison {
  const missing = brokerValue.trim().length === 0;
  const matches = normalize(internalValue) === normalize(brokerValue);
  return {
    field,
    internal: internalValue,
    broker: missing ? "Not extracted" : brokerValue,
    status: missing ? "missing" : matches ? "match" : "mismatch",
    difference: missing ? "Field missing" : matches ? undefined : "Values differ",
  };
}

export function compareTrade(
  internal: InternalTrade,
  broker: BrokerConfirmation,
  tolerances: ToleranceSettings = DEFAULT_TOLERANCES,
): MatchResult {
  const fields: FieldComparison[] = [];

  fields.push(
    textComparison("Trade ID", internal.tradeId, broker.tradeId),
    (() => {
      const missing = !broker.instrument.name.trim();
      const internalLabel = `${internal.instrument.name} · ${internal.instrument.ticker}`;
      const brokerLabel = missing
        ? "Not extracted"
        : `${broker.instrument.name} · ${broker.instrument.ticker}`;
      const matches =
        normalize(internal.instrument.name) ===
          normalize(broker.instrument.name) &&
        normalize(internal.instrument.ticker) ===
          normalize(broker.instrument.ticker);
      return {
        field: "Instrument / Security",
        internal: internalLabel,
        broker: brokerLabel,
        status: missing ? "missing" : matches ? "match" : "mismatch",
        difference: missing ? "Field missing" : matches ? undefined : "Different security",
      } satisfies FieldComparison;
    })(),
    textComparison("Counterparty", internal.counterparty, broker.counterparty),
    (() => {
      if (!broker.quantity || broker.quantity <= 0) {
        return {
          field: "Quantity",
          internal: formatNumber(internal.quantity),
          broker: "Not extracted",
          status: "missing",
          difference: "Field missing",
        } satisfies FieldComparison;
      }
      const diff = broker.quantity - internal.quantity;
      if (diff === 0) {
        return {
          field: "Quantity",
          internal: formatNumber(internal.quantity),
          broker: formatNumber(broker.quantity),
          status: "match",
        } satisfies FieldComparison;
      }
      const withinTolerance =
        Math.abs(diff) <= Math.max(0, tolerances.quantityUnits);
      return {
        field: "Quantity",
        internal: formatNumber(internal.quantity),
        broker: formatNumber(broker.quantity),
        status: withinTolerance ? "partial" : "mismatch",
        difference: `${diff > 0 ? "+" : ""}${formatNumber(diff)} units`,
      } satisfies FieldComparison;
    })(),
    (() => {
      if (!broker.price || broker.price <= 0) {
        return {
          field: "Price",
          internal: formatMoney(internal.price, internal.currency, {
            decimals: 4,
          }),
          broker: "Not extracted",
          status: "missing",
          difference: "Field missing",
        } satisfies FieldComparison;
      }
      const diff = broker.price - internal.price;
      const pct = (diff / internal.price) * 100;
      if (Math.abs(diff) < 0.0000001) {
        return {
          field: "Price",
          internal: formatMoney(internal.price, internal.currency, {
            decimals: 4,
          }),
          broker: formatMoney(broker.price, broker.currency, { decimals: 4 }),
          status: "match",
        } satisfies FieldComparison;
      }
      return {
        field: "Price",
        internal: formatMoney(internal.price, internal.currency, {
          decimals: 4,
        }),
        broker: formatMoney(broker.price, broker.currency, { decimals: 4 }),
        status:
          Math.abs(pct) <= Math.max(0, tolerances.pricePct)
            ? "partial"
            : "mismatch",
        difference: `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`,
      } satisfies FieldComparison;
    })(),
    (() => {
      const missing = !broker.tradeDate;
      const matches = broker.tradeDate === internal.tradeDate;
      return {
        field: "Trade Date",
        internal: internal.tradeDate,
        broker: broker.tradeDate || "Not extracted",
        status: missing ? "missing" : matches ? "match" : "mismatch",
        difference: missing
          ? "Field missing"
          : matches
            ? undefined
            : "Date differs",
      } satisfies FieldComparison;
    })(),
    (() => {
      const missing = !broker.settlementDate;
      const matches = broker.settlementDate === internal.settlementDate;
      if (matches) {
        return {
          field: "Settlement Date",
          internal: internal.settlementDate,
          broker: broker.settlementDate,
          status: "match",
        } satisfies FieldComparison;
      }
      const diffDays = Math.round(
        (new Date(broker.settlementDate).getTime() -
          new Date(internal.settlementDate).getTime()) /
          86400000,
      );
      return {
        field: "Settlement Date",
        internal: internal.settlementDate,
        broker: broker.settlementDate || "Not extracted",
        status: missing
          ? "missing"
          : Math.abs(diffDays) <= Math.max(0, tolerances.settlementDays)
            ? "partial"
            : "mismatch",
        difference: missing
          ? "Field missing"
          : `${diffDays > 0 ? "+" : ""}${diffDays} day${Math.abs(diffDays) === 1 ? "" : "s"}`,
      } satisfies FieldComparison;
    })(),
    textComparison("Currency", internal.currency, broker.currency),
    textComparison(
      "Transaction Type",
      internal.transactionType,
      broker.transactionType,
    ),
  );

  const discrepancies = fields.filter(
    (field) => field.status === "mismatch" || field.status === "missing",
  );
  const missingFields = fields.filter((field) => field.status === "missing");
  const partials = fields.filter((field) => field.status === "partial");

  const penalties = fields.reduce((total, field) => {
    if (field.status === "mismatch") return total + (FIELD_PENALTY[field.field] ?? 15);
    if (field.status === "missing") return total + (FIELD_PENALTY[field.field] ?? 15) + 6;
    if (field.status === "partial") return total + 3;
    return total;
  }, 0);

  const confidence =
    discrepancies.length === 0 && partials.length === 0
      ? 100
      : Math.max(20, Math.min(98, Math.round(100 - penalties)));

  const exposureUsd = computeExposure(internal, broker, fields);

  return {
    internalTradeId: internal.id,
    confirmationId: broker.id,
    fields,
    confidence,
    status:
      discrepancies.length > 0
        ? "exception"
        : partials.length > 0
          ? "review"
          : "matched",
    discrepancies,
    missingFields,
    exposureUsd,
  };
}

function computeExposure(
  internal: InternalTrade,
  broker: BrokerConfirmation,
  fields: FieldComparison[],
): number {
  const notional = toUsd(internal.quantity * internal.price, internal.currency);
  const byField = (name: string) => fields.find((field) => field.field === name);

  const quantityField = byField("Quantity");
  if (quantityField?.status === "mismatch") {
    return toUsd(
      Math.abs(broker.quantity - internal.quantity) * internal.price,
      internal.currency,
    );
  }

  const priceField = byField("Price");
  if (priceField?.status === "mismatch") {
    return toUsd(
      Math.abs(broker.price - internal.price) * internal.quantity,
      internal.currency,
    );
  }

  const settlementField = byField("Settlement Date");
  if (settlementField?.status === "mismatch") {
    return notional * 0.08;
  }

  return notional;
}

export function deriveCategory(match: MatchResult): ExceptionCategory {
  if (match.missingFields.length > 0) return "Missing trade information";
  const mismatched = new Set(
    match.discrepancies.map((field) => field.field),
  );
  if (mismatched.has("Instrument / Security")) return "Instrument mismatch";
  if (mismatched.has("Counterparty")) return "Counterparty mismatch";
  if (mismatched.has("Quantity")) return "Quantity mismatch";
  if (mismatched.has("Price")) return "Price mismatch";
  if (mismatched.has("Settlement Date")) return "Settlement date mismatch";
  if (mismatched.has("Trade ID")) return "Missing trade information";
  return "Price mismatch";
}

const CATEGORY_SEVERITY: Record<ExceptionCategory, number> = {
  "Missing trade information": 16,
  "Instrument mismatch": 15,
  "Counterparty mismatch": 13,
  "Quantity mismatch": 12,
  "Price mismatch": 10,
  "Settlement date mismatch": 8,
};

export function computeRiskScore(
  category: ExceptionCategory,
  exposureUsd: number,
  settlementDate: string,
): number {
  const exposureScore = Math.min(
    34,
    Math.max(6, Math.log10(Math.max(exposureUsd, 1_000)) * 4.4),
  );
  const days = daysUntil(settlementDate);
  const urgency =
    days <= 0 ? 20 : days <= 1 ? 17 : days <= 2 ? 13 : days <= 4 ? 9 : 5;
  return Math.min(
    99,
    Math.round(24 + exposureScore + CATEGORY_SEVERITY[category] + urgency),
  );
}

export function getRiskLevel(
  score: number,
  thresholds: RiskThresholds,
): RiskLevel {
  if (score >= thresholds.critical) return "critical";
  if (score >= thresholds.high) return "high";
  if (score >= Math.max(30, thresholds.high - 25)) return "medium";
  return "low";
}

export function getPriority(level: RiskLevel): Priority {
  switch (level) {
    case "critical":
      return "P1";
    case "high":
      return "P2";
    case "medium":
      return "P3";
    default:
      return "P4";
  }
}

export function getFieldStatusLabel(status: FieldStatus): string {
  switch (status) {
    case "match":
      return "Exact match";
    case "partial":
      return "Within tolerance";
    case "mismatch":
      return "Mismatch";
    case "missing":
      return "Missing";
  }
}

export const EXCEPTION_CATEGORIES: ExceptionCategory[] = [
  "Price mismatch",
  "Quantity mismatch",
  "Settlement date mismatch",
  "Counterparty mismatch",
  "Missing trade information",
  "Instrument mismatch",
];

export const RECOMMENDED_ACTIONS: Record<ExceptionCategory, string[]> = {
  "Price mismatch": [
    "Request broker verification of the executed price",
    "Validate the confirmation price against market data for the trade timestamp",
    "Approve the verified correction once the broker responds",
  ],
  "Quantity mismatch": [
    "Request broker verification of the executed quantity",
    "Check for partial fills or an aggregated allocation",
    "Approve the verified correction or amend the allocation",
  ],
  "Settlement date mismatch": [
    "Request broker verification of the contractual settlement date",
    "Check the market calendar for holidays and cut-offs",
    "Approve the verified correction before the settlement window closes",
  ],
  "Counterparty mismatch": [
    "Confirm the executing broker and legal entity",
    "Verify the confirmation against the order routing record",
    "Reassign the trade to the correct counterparty with four-eyes approval",
  ],
  "Missing trade information": [
    "Request a reissued confirmation from the broker",
    "Re-run document extraction on the source confirmation",
    "Escalate if the confirmation cannot be repaired before settlement",
  ],
  "Instrument mismatch": [
    "Verify the security identifier (ISIN / ticker) reported by the broker",
    "Check for a corporate action or symbol change",
    "Escalate to the instrument reference data team for validation",
  ],
};
