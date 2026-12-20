import type {
  ExceptionCategory,
  FieldStatus,
  Priority,
  RiskLevel,
  RiskThresholds,
  ToleranceSettings,
} from "@/types";
import { daysUntil } from "@/lib/utils";

export const DEFAULT_TOLERANCES: ToleranceSettings = {
  pricePct: 0.1,
  quantityUnits: 0,
  settlementDays: 0,
  tradeDateDays: 0,
};

const CATEGORY_SEVERITY: Record<ExceptionCategory, number> = {
  "Missing trade information": 16,
  "Unmatched confirmation": 16,
  "Instrument mismatch": 15,
  "Trade reference mismatch": 14,
  "Counterparty mismatch": 13,
  "Quantity mismatch": 12,
  "Price mismatch": 10,
  "Settlement date mismatch": 8,
  "Trade date mismatch": 8,
  "Currency mismatch": 9,
  "Transaction type mismatch": 9,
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
  const days = settlementDate ? daysUntil(settlementDate) : 7;
  const urgency =
    days <= 0 ? 20 : days <= 1 ? 17 : days <= 2 ? 13 : days <= 4 ? 9 : 5;
  return Math.min(
    99,
    Math.round(
      24 + exposureScore + (CATEGORY_SEVERITY[category] ?? 10) + urgency,
    ),
  );
}

export function getRiskLevel(
  score: number,
  thresholds: RiskThresholds = { high: 70, critical: 85 },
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
  "Trade date mismatch",
  "Counterparty mismatch",
  "Missing trade information",
  "Instrument mismatch",
  "Currency mismatch",
  "Transaction type mismatch",
  "Trade reference mismatch",
  "Unmatched confirmation",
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
  "Trade date mismatch": [
    "Confirm the execution date with the broker and trade blotter",
    "Check timezone cut-offs and late booking conventions",
    "Approve the correction once the execution date is evidenced",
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
  "Currency mismatch": [
    "Confirm the settlement currency with the broker",
    "Verify the trade was not booked under the wrong currency pair",
    "Approve the correction after checking FX settlement instructions",
  ],
  "Transaction type mismatch": [
    "Confirm whether the broker confirmation is for a buy or sell",
    "Check the order record and allocation instructions",
    "Correct the side only after reviewing the original instruction",
  ],
  "Trade reference mismatch": [
    "Confirm the trade reference used by the broker",
    "Check for internally generated versus external identifiers",
    "Record a correction only after verifying the intended trade linkage",
  ],
  "Unmatched confirmation": [
    "Check whether the corresponding internal trade has been booked",
    "Verify the extracted fields against the source document",
    "Review the matching candidates and escalate if no trade can be identified",
  ],
};
