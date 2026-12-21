import type {
  BrokerConfirmation,
  FieldComparison,
  InternalTrade,
  MatchResult,
} from "@/types";
import {
  daysUntil,
  formatDate,
  formatMoney,
  formatPercent,
  formatUsdCompact,
  toUsd,
} from "@/lib/utils";

export interface AiExplanation {
  headline: string;
  paragraphs: string[];
  confidenceNote: string;
}

function settlementPhrase(settlementDate: string): string {
  if (!settlementDate) return "settlement timing is not yet available";
  const days = daysUntil(settlementDate);
  if (days < 0) return "the settlement date has already passed";
  if (days === 0) return "settlement is due today";
  if (days === 1) return "settlement is due tomorrow";
  return `settlement is due in ${days} days`;
}

function fieldLine(field: FieldComparison): string {
  return `${field.field} (${field.status}${field.difference ? `: ${field.difference}` : ""})`;
}

export function buildExplanation(
  match: MatchResult,
  internal: InternalTrade | null,
  broker: BrokerConfirmation | null,
  riskScore: number,
  riskLabel: string,
): AiExplanation {
  const primary =
    match.missingFields[0] ??
    match.discrepancies.find((field) =>
      [
        "Instrument",
        "Counterparty",
        "Quantity",
        "Price",
        "Settlement Date",
      ].includes(field.field),
    ) ??
    match.discrepancies[0];

  const field = primary?.field ?? "trade attributes";
  const matchedCount = match.fields.filter(
    (item) => item.status === "match",
  ).length;
  const tradeLabel = internal
    ? internal.tradeId
    : broker?.tradeId || "unmatched confirmation";
  const headline = `${field} variance detected on ${tradeLabel}`;

  const sentences: string[] = [];
  const sourceName =
    broker?.document.fileName ?? broker?.confirmationRef ?? "Extracted record";

  sentences.push(
    internal
      ? `The broker confirmation ${sourceName} was compared against the internal book of record for ${internal.tradeId}. ${matchedCount} of ${match.fields.length} fields matched exactly, producing a match confidence of ${formatPercent(match.confidence, 0)}. Category: ${match.category}.`
      : `The broker confirmation ${sourceName} could not be associated with an internal trade. The deterministic matching engine evaluated ${matchedCount} of ${match.fields.length} fields and classified the result as ${match.category}.`,
  );

  if (primary) {
    if (primary.field === "Price" && internal && broker) {
      const delta = broker.price - internal.price;
      const pct = internal.price ? (delta / internal.price) * 100 : 0;
      sentences.push(
        `The confirmation reports a price of ${formatMoney(broker.price, broker.currency, {
          decimals: 4,
        })} while the internal record shows ${formatMoney(internal.price, internal.currency, {
          decimals: 4,
        })}. The difference is ${formatMoney(Math.abs(delta), internal.currency, {
          decimals: 4,
        })} per unit (${pct > 0 ? "+" : ""}${pct.toFixed(2)}%), outside the configured tolerance.`,
      );
    } else if (primary.field === "Quantity" && internal && broker) {
      const delta = broker.quantity - internal.quantity;
      sentences.push(
        `The confirmation reports ${broker.quantity.toLocaleString()} units against an internal quantity of ${internal.quantity.toLocaleString()}. The difference of ${Math.abs(delta).toLocaleString()} units cannot be absorbed by the current quantity tolerance.`,
      );
    } else if (primary.field === "Settlement Date" && internal && broker) {
      sentences.push(
        `The broker reports a settlement date of ${formatDate(broker.settlementDate)} whereas the internal record expects ${formatDate(internal.settlementDate)}. This timing difference affects funding and fails the settlement-date tolerance check.`,
      );
    } else if (primary.field === "Counterparty" && broker) {
      sentences.push(
        `The counterparty on the confirmation is ${broker.counterparty || "not extracted"}, while the internal trade is booked against ${internal?.counterparty ?? "no internal counterparty"}. Verify the legal entity or give-up arrangement before acting.`,
      );
    } else if (primary.field === "Instrument" && broker) {
      sentences.push(
        `The confirmation references ${broker.instrument.name || "an unidentified instrument"} (${broker.instrument.ticker || "no ticker"}) while the internal trade is for ${internal?.instrument.name ?? "no matched trade"} (${internal?.instrument.ticker ?? "n/a"}). The security identifiers do not reconcile.`,
      );
    } else {
      sentences.push(
        `The ${field.toLowerCase()} on the confirmation differs from the internal record (${primary.internal === "Not extracted" ? "missing" : primary.internal} vs ${primary.broker}) and could not be reconciled within the configured tolerances.`,
      );
    }
  }

  if (match.missingFields.length > 0) {
    const missingLabels = match.missingFields.map((item) => item.field).join(", ");
    sentences.push(
      `Extraction could not reliably populate ${missingLabels}. The confirmation should be re-requested or reprocessed before any correction is applied.`,
    );
  }

  if (match.discrepancies.length > 1) {
    sentences.push(
      `Additional discrepancies: ${match.discrepancies.slice(1, 4).map(fieldLine).join("; ")}.`,
    );
  }

  const settlementDate =
    internal?.settlementDate ?? broker?.settlementDate ?? "";
  sentences.push(
    `Estimated financial exposure from this variance is ${formatUsdCompact(match.exposureUsd)}. ${settlementPhrase(settlementDate).replace(/^./, (char) => char.toUpperCase())}. The backend risk engine scored this exception ${riskScore}/100 (${riskLabel}).`,
  );

  sentences.push(
    "No trade record has been altered automatically. Any correction must be authorized by an approver and is written to the append-only audit trail with the previous and new values.",
  );

  return {
    headline,
    paragraphs: sentences,
    confidenceNote: `Confidence reflects deterministic field matching (${matchedCount}/${match.fields.length} fields)${broker ? ` plus document extraction confidence of ${broker.document.extractionConfidence}%` : ""}. Engine result: ${match.category}.`,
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
  return `${formatUsdCompact(toUsd(trade.quantity * trade.price, trade.currency))} notional`;
}
