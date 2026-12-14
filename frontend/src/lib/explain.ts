import type { MatchResult } from "@/types";
import type { BrokerConfirmation, InternalTrade } from "@/types";
import {
  daysUntil,
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  toUsd,
} from "@/lib/utils";

export interface AiExplanation {
  headline: string;
  paragraphs: string[];
  confidenceNote: string;
}

function settlementPhrase(settlementDate: string): string {
  const days = daysUntil(settlementDate);
  if (days < 0) return "the settlement date has already passed";
  if (days === 0) return "settlement is due today";
  if (days === 1) return "settlement is due tomorrow";
  return `settlement is due in ${days} days`;
}

export function buildExplanation(
  match: MatchResult,
  internal: InternalTrade,
  broker: BrokerConfirmation,
  riskScore: number,
  riskLabel: string,
): AiExplanation {
  const primary =
    match.missingFields[0] ??
    match.discrepancies.find((field) =>
      [
        "Instrument / Security",
        "Counterparty",
        "Quantity",
        "Price",
        "Settlement Date",
      ].includes(field.field),
    ) ??
    match.discrepancies[0];

  const field = primary?.field ?? "trade attributes";
  const matchedCount = match.fields.filter((item) => item.status === "match").length;
  const headline = `${field} variance detected on ${internal.tradeId}`;

  const sentences: string[] = [];

  sentences.push(
    `The broker confirmation ${broker.confirmationRef} was compared against the internal book of record for ${internal.tradeId}. ${matchedCount} of ${match.fields.length} fields matched exactly, producing an automated match confidence of ${formatPercent(match.confidence, 0)}.`,
  );

  if (primary) {
    if (primary.field === "Price") {
      const delta = broker.price - internal.price;
      const pct = (delta / internal.price) * 100;
      sentences.push(
        `The confirmation reports a price of ${formatMoney(broker.price, broker.currency, {
          decimals: 4,
        })} while the internal record shows ${formatMoney(internal.price, internal.currency, {
          decimals: 4,
        })}. The difference is ${formatMoney(Math.abs(delta), internal.currency, {
          decimals: 4,
        })} per unit (${pct > 0 ? "+" : ""}${pct.toFixed(2)}%), which exceeds the configured price tolerance.`,
      );
    } else if (primary.field === "Quantity") {
      const delta = broker.quantity - internal.quantity;
      sentences.push(
        `The confirmation reports ${formatNumber(broker.quantity)} units against an internal quantity of ${formatNumber(internal.quantity)}. The ${formatNumber(Math.abs(delta))}-unit variance is consistent with either a partial fill or an aggregation error and cannot be absorbed by the current quantity tolerance.`,
      );
    } else if (primary.field === "Settlement Date") {
      sentences.push(
        `The broker reports a settlement date of ${formatDate(broker.settlementDate)} whereas the internal record expects ${formatDate(internal.settlementDate)}. This timing difference affects funding and fails the settlement-date tolerance check.`,
      );
    } else if (primary.field === "Counterparty") {
      sentences.push(
        `The executing counterparty on the confirmation is ${broker.counterparty}, while the internal trade is booked against ${internal.counterparty}. This may reflect a legal-entity or give-up mismatch and requires verification before settlement.`,
      );
    } else if (primary.field === "Instrument / Security") {
      sentences.push(
        `The confirmation references ${broker.instrument.name} (${broker.instrument.ticker}) but the internal trade is for ${internal.instrument.name} (${internal.instrument.ticker}). The security identifiers do not reconcile, indicating a possible wrong-way confirmation or booking error.`,
      );
    } else if (primary.field === "Trade ID") {
      sentences.push(
        `The broker reference ${broker.tradeId} could not be associated with internal trade ${internal.tradeId}. The pairing was established from the confirmation payload, but the identifier itself does not reconcile.`,
      );
    } else {
      sentences.push(
        `The ${field.toLowerCase()} on the confirmation differs from the internal record and could not be reconciled within the configured tolerances.`,
      );
    }
  }

  if (match.missingFields.length > 0) {
    const missingLabels = match.missingFields.map((item) => item.field).join(", ");
    sentences.push(
      `Extraction could not reliably populate ${missingLabels}. The confirmation should be re-requested or reprocessed before any financial correction is applied.`,
    );
  }

  const exposure = formatMoney(match.exposureUsd, "USD", { compact: true });
  sentences.push(
    `Estimated financial exposure from this variance is ${exposure}, and ${settlementPhrase(internal.settlementDate)}. The risk engine scored this exception ${riskScore}/100 (${riskLabel}), placing it in the current review queue.`,
  );

  sentences.push(
    "No trade record has been altered automatically. Any correction must be authorized by an operations reviewer and will be written to the append-only audit trail with the previous and new values.",
  );

  return {
    headline,
    paragraphs: sentences,
    confidenceNote: `Model confidence reflects deterministic field matching (${matchedCount}/${match.fields.length} fields) plus document extraction confidence of ${broker.document.extractionConfidence}%.`,
  };
}

export const RISK_COPY: Record<
  "low" | "medium" | "high" | "critical",
  { label: string; rationale: string }
> = {
  low: {
    label: "Low",
    rationale: "Within operational tolerance; monitor through standard review.",
  },
  medium: {
    label: "Medium",
    rationale:
      "Material field variance with adequate time before settlement; standard review queue.",
  },
  high: {
    label: "High",
    rationale:
      "Large exposure or near-term settlement. Prioritized for an operations reviewer.",
  },
  critical: {
    label: "Critical",
    rationale:
      "Immediate settlement or risk-control impact. Requires escalation and four-eyes approval.",
  },
};

export function exposureLabel(trade: InternalTrade): string {
  return `${formatMoney(toUsd(trade.quantity * trade.price, trade.currency), "USD", {
    compact: true,
  })} notional`;
}
