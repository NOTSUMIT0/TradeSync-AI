import { describe, expect, it } from "vitest";
import type {
  BrokerConfirmation,
  InternalTrade,
  ToleranceSettings,
} from "@/types";
import {
  compareTrade,
  deriveCategory,
  getPriority,
  getRiskLevel,
} from "@/lib/matching";

const TOLERANCES: ToleranceSettings = {
  pricePct: 0.1,
  quantityUnits: 0,
  settlementDays: 0,
};

const internalTrade: InternalTrade = {
  id: "int-1",
  tradeId: "TS-2026-1001",
  instrument: {
    name: "Apple Inc.",
    ticker: "AAPL",
    isin: "US0378331005",
    assetClass: "Equity",
  },
  counterparty: "Goldman Sachs",
  quantity: 2500,
  price: 184.5,
  currency: "USD",
  tradeDate: "2026-12-10",
  settlementDate: "2026-12-14",
  transactionType: "Buy",
  desk: "Equities",
  trader: "Alex Morgan",
  createdAt: "2026-12-10T09:30:00.000Z",
};

function brokerConfirmation(
  overrides: Partial<BrokerConfirmation> = {},
): BrokerConfirmation {
  return {
    id: "broker-1",
    confirmationRef: "GS-88231",
    internalTradeId: internalTrade.id,
    tradeId: internalTrade.tradeId,
    instrument: { ...internalTrade.instrument },
    counterparty: internalTrade.counterparty,
    quantity: internalTrade.quantity,
    price: internalTrade.price,
    currency: internalTrade.currency,
    tradeDate: internalTrade.tradeDate,
    settlementDate: internalTrade.settlementDate,
    transactionType: internalTrade.transactionType,
    receivedAt: "2026-12-10T10:05:00.000Z",
    document: {
      fileName: "GS-88231.pdf",
      format: "PDF",
      sizeKb: 184,
      pages: 1,
      extractionConfidence: 98,
    },
    ...overrides,
  };
}

describe("compareTrade", () => {
  it("returns a full match when every field reconciles", () => {
    const result = compareTrade(
      internalTrade,
      brokerConfirmation(),
      TOLERANCES,
    );

    expect(result.status).toBe("matched");
    expect(result.confidence).toBe(100);
    expect(result.discrepancies).toHaveLength(0);
    expect(result.missingFields).toHaveLength(0);
    expect(result.fields).toHaveLength(9);
  });

  it("raises a price exception beyond tolerance", () => {
    const result = compareTrade(
      internalTrade,
      brokerConfirmation({ price: 186.35 }),
      TOLERANCES,
    );
    const price = result.fields.find((field) => field.field === "Price");

    expect(result.status).toBe("exception");
    expect(price?.status).toBe("mismatch");
    expect(result.exposureUsd).toBeGreaterThan(0);
    expect(deriveCategory(result)).toBe("Price mismatch");
  });

  it("treats a small price variance as review within tolerance", () => {
    const result = compareTrade(
      internalTrade,
      brokerConfirmation({ price: 184.6 }),
      TOLERANCES,
    );

    expect(result.status).toBe("review");
    expect(result.confidence).toBe(97);
    expect(result.discrepancies).toHaveLength(0);
  });

  it("treats an unextracted quantity as a missing field", () => {
    const result = compareTrade(
      internalTrade,
      brokerConfirmation({ quantity: 0 }),
      TOLERANCES,
    );

    expect(result.status).toBe("exception");
    expect(result.missingFields.map((field) => field.field)).toContain(
      "Quantity",
    );
    expect(deriveCategory(result)).toBe("Missing trade information");
  });

  it("detects quantity and settlement-date mismatches", () => {
    const result = compareTrade(
      internalTrade,
      brokerConfirmation({
        quantity: 2400,
        settlementDate: "2026-12-16",
      }),
      TOLERANCES,
    );

    expect(result.status).toBe("exception");
    expect(result.discrepancies.map((field) => field.field)).toEqual(
      expect.arrayContaining(["Quantity", "Settlement Date"]),
    );
    expect(deriveCategory(result)).toBe("Quantity mismatch");
  });
});

describe("risk helpers", () => {
  it("maps scores using the configured thresholds", () => {
    const thresholds = { high: 70, critical: 85 };

    expect(getRiskLevel(50, thresholds)).toBe("medium");
    expect(getRiskLevel(70, thresholds)).toBe("high");
    expect(getRiskLevel(85, thresholds)).toBe("critical");
  });

  it("maps risk levels to operational priority", () => {
    expect(getPriority("critical")).toBe("P1");
    expect(getPriority("high")).toBe("P2");
    expect(getPriority("medium")).toBe("P3");
    expect(getPriority("low")).toBe("P4");
  });
});
