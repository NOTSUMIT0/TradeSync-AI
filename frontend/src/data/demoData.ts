import type {
  AppNotification,
  AppSettings,
  AppState,
  AuditEvent,
  BrokerConfirmation,
  ConfirmationState,
  ConfirmationStatus,
  Currency,
  DocumentFormat,
  ExceptionRecord,
  Instrument,
  InternalTrade,
  TransactionType,
} from "@/types";
import {
  compareTrade,
  computeRiskScore,
  DEFAULT_TOLERANCES,
  deriveCategory,
} from "@/lib/matching";
import { addDays, startOfDay } from "@/lib/utils";

export const REVIEWERS = [
  "Priya Nair",
  "Daniel Cho",
  "Amaka Obi",
  "Lucas Meyer",
  "Sofia Alvarez",
];

export const DEFAULT_SETTINGS: AppSettings = {
  profile: {
    name: "Ritesh Sharma",
    email: "ritesh.sharma@tradesync.ai",
    role: "Operations Lead",
    team: "Post-Trade Operations",
  },
  notifications: {
    exceptionAlerts: true,
    documentProcessing: true,
    dailyDigest: true,
    email: true,
    desktop: false,
  },
  riskThresholds: {
    high: 70,
    critical: 85,
  },
  tolerances: {
    pricePct: 0.1,
    quantityUnits: 0,
    settlementDays: 0,
  },
  workflow: {
    autoAssign: true,
    requireDualApproval: true,
    autoEscalateHours: 6,
  },
  application: {
    density: "comfortable",
    animations: true,
  },
};

const CATALOG: Record<string, Instrument> = {
  AAPL: {
    name: "Apple Inc.",
    ticker: "AAPL",
    isin: "US0378331005",
    assetClass: "Equity",
  },
  MSFT: {
    name: "Microsoft Corp.",
    ticker: "MSFT",
    isin: "US5949181045",
    assetClass: "Equity",
  },
  NVDA: {
    name: "NVIDIA Corp.",
    ticker: "NVDA",
    isin: "US67066G1040",
    assetClass: "Equity",
  },
  UST10Y: {
    name: "US Treasury 4.25% 2036",
    ticker: "UST10Y",
    isin: "US91282CLF67",
    assetClass: "Fixed Income",
  },
  ASML: {
    name: "ASML Holding NV",
    ticker: "ASML",
    isin: "NL0010273215",
    assetClass: "Equity",
  },
  SAP: {
    name: "SAP SE",
    ticker: "SAP",
    isin: "DE0007164600",
    assetClass: "Equity",
  },
  BP: {
    name: "BP plc",
    ticker: "BP",
    isin: "GB0007980591",
    assetClass: "Equity",
  },
  SHEL: {
    name: "Shell plc",
    ticker: "SHEL",
    isin: "GB00BP6MXD84",
    assetClass: "Equity",
  },
  HSBA: {
    name: "HSBC Holdings plc",
    ticker: "HSBA",
    isin: "GB0005405286",
    assetClass: "Equity",
  },
  TOYOTA: {
    name: "Toyota Motor Corp.",
    ticker: "7203",
    isin: "JP3633400001",
    assetClass: "Equity",
  },
  SONY: {
    name: "Sony Group Corp.",
    ticker: "6758",
    isin: "JP3435000009",
    assetClass: "Equity",
  },
  NESN: {
    name: "Nestlé SA",
    ticker: "NESN",
    isin: "CH0038863350",
    assetClass: "Equity",
  },
  UBSG: {
    name: "UBS Group AG",
    ticker: "UBSG",
    isin: "CH0244767585",
    assetClass: "Equity",
  },
  ES: {
    name: "E-mini S&P 500 Future",
    ticker: "ES",
    isin: "CME-ES-2026",
    assetClass: "Futures",
  },
  IWDA: {
    name: "iShares Core MSCI World",
    ticker: "IWDA",
    isin: "IE00B4L5Y983",
    assetClass: "ETF",
  },
  BRN: {
    name: "Brent Crude Future",
    ticker: "BRN",
    isin: "ICE-BRN-2027",
    assetClass: "Commodity",
  },
  EURUSD: {
    name: "EUR/USD Spot",
    ticker: "EURUSD",
    isin: "FX-EURUSD",
    assetClass: "FX",
  },
  DBK: {
    name: "Deutsche Bank AG",
    ticker: "DBK",
    isin: "DE0005140008",
    assetClass: "Equity",
  },
  GOOGL: {
    name: "Alphabet Inc.",
    ticker: "GOOGL",
    isin: "US02079K3059",
    assetClass: "Equity",
  },
  META: {
    name: "Meta Platforms Inc.",
    ticker: "META",
    isin: "US30303M1027",
    assetClass: "Equity",
  },
  UST5Y: {
    name: "US Treasury 4.00% 2031",
    ticker: "UST5Y",
    isin: "US91282CKK69",
    assetClass: "Fixed Income",
  },
  ROG: {
    name: "Roche Holding AG",
    ticker: "ROG",
    isin: "CH0012032048",
    assetClass: "Equity",
  },
};

interface TradeSpec {
  key: string;
  counterparty: string;
  quantity: number;
  price: number;
  currency: Currency;
  side: TransactionType;
  tradeOffset: number;
  settlementOffset: number;
  desk: string;
}

const SPECS: TradeSpec[] = [
  { key: "AAPL", counterparty: "Goldman Sachs", quantity: 12500, price: 242.18, currency: "USD", side: "Buy", tradeOffset: 8, settlementOffset: 6, desk: "Equity Sales" },
  { key: "MSFT", counterparty: "Morgan Stanley", quantity: 8400, price: 438.62, currency: "USD", side: "Sell", tradeOffset: 8, settlementOffset: 7, desk: "Equity Sales" },
  { key: "NVDA", counterparty: "Citadel Securities", quantity: 15200, price: 187.44, currency: "USD", side: "Buy", tradeOffset: 7, settlementOffset: 2, desk: "Equity Derivatives" },
  { key: "UST10Y", counterparty: "J.P. Morgan Securities", quantity: 2500000, price: 99.42, currency: "USD", side: "Buy", tradeOffset: 7, settlementOffset: 5, desk: "Rates" },
  { key: "ASML", counterparty: "Deutsche Bank", quantity: 3600, price: 742.5, currency: "EUR", side: "Sell", tradeOffset: 6, settlementOffset: 4, desk: "European Equities" },
  { key: "SAP", counterparty: "UBS Investment Bank", quantity: 9800, price: 214.8, currency: "EUR", side: "Buy", tradeOffset: 6, settlementOffset: 3, desk: "European Equities" },
  { key: "BP", counterparty: "Barclays Capital", quantity: 145000, price: 4.82, currency: "GBP", side: "Sell", tradeOffset: 5, settlementOffset: 6, desk: "UK Cash Equities" },
  { key: "SHEL", counterparty: "Citi Markets", quantity: 62500, price: 27.36, currency: "GBP", side: "Buy", tradeOffset: 5, settlementOffset: 5, desk: "UK Cash Equities" },
  { key: "HSBA", counterparty: "Nomura Securities", quantity: 82000, price: 7.42, currency: "GBP", side: "Buy", tradeOffset: 4, settlementOffset: 1, desk: "UK Cash Equities" },
  { key: "TOYOTA", counterparty: "BNP Paribas", quantity: 48000, price: 2915, currency: "JPY", side: "Sell", tradeOffset: 4, settlementOffset: 7, desk: "Asia Equities" },
  { key: "SONY", counterparty: "Jefferies LLC", quantity: 26000, price: 3480, currency: "JPY", side: "Buy", tradeOffset: 3, settlementOffset: 6, desk: "Asia Equities" },
  { key: "NESN", counterparty: "Societe Generale", quantity: 18500, price: 84.6, currency: "CHF", side: "Sell", tradeOffset: 3, settlementOffset: 4, desk: "Swiss Equities" },
  { key: "UBSG", counterparty: "UBS Investment Bank", quantity: 54000, price: 27.85, currency: "CHF", side: "Buy", tradeOffset: 2, settlementOffset: 5, desk: "Swiss Equities" },
  { key: "ES", counterparty: "Goldman Sachs", quantity: 120, price: 5842.5, currency: "USD", side: "Buy", tradeOffset: 2, settlementOffset: 2, desk: "Listed Derivatives" },
  { key: "IWDA", counterparty: "Citadel Securities", quantity: 21000, price: 112.36, currency: "USD", side: "Buy", tradeOffset: 2, settlementOffset: 6, desk: "ETF Trading" },
  { key: "BRN", counterparty: "Morgan Stanley", quantity: 3500, price: 78.92, currency: "USD", side: "Sell", tradeOffset: 1, settlementOffset: 4, desk: "Commodities" },
  { key: "EURUSD", counterparty: "Deutsche Bank", quantity: 4000000, price: 1.0874, currency: "USD", side: "Buy", tradeOffset: 1, settlementOffset: 3, desk: "FX" },
  { key: "DBK", counterparty: "Barclays Capital", quantity: 95000, price: 18.64, currency: "EUR", side: "Sell", tradeOffset: 1, settlementOffset: 3, desk: "European Equities" },
  { key: "AAPL", counterparty: "J.P. Morgan Securities", quantity: 22000, price: 244.05, currency: "USD", side: "Buy", tradeOffset: 0, settlementOffset: 5, desk: "Equity Sales" },
  { key: "NVDA", counterparty: "Morgan Stanley", quantity: 9800, price: 189.12, currency: "USD", side: "Sell", tradeOffset: 0, settlementOffset: 7, desk: "Equity Derivatives" },
  { key: "MSFT", counterparty: "Goldman Sachs", quantity: 6100, price: 441.2, currency: "USD", side: "Sell", tradeOffset: 0, settlementOffset: 3, desk: "Equity Sales" },
  { key: "ASML", counterparty: "Citadel Securities", quantity: 2200, price: 751.4, currency: "EUR", side: "Buy", tradeOffset: 0, settlementOffset: 6, desk: "European Equities" },
  { key: "UST10Y", counterparty: "Citi Markets", quantity: 1750000, price: 99.18, currency: "USD", side: "Sell", tradeOffset: 1, settlementOffset: 5, desk: "Rates" },
  { key: "BP", counterparty: "Jefferies LLC", quantity: 210000, price: 4.79, currency: "GBP", side: "Buy", tradeOffset: 1, settlementOffset: 5, desk: "UK Cash Equities" },
  { key: "TOYOTA", counterparty: "Nomura Securities", quantity: 32000, price: 2942, currency: "JPY", side: "Buy", tradeOffset: 2, settlementOffset: 8, desk: "Asia Equities" },
  { key: "NESN", counterparty: "UBS Investment Bank", quantity: 12000, price: 85.1, currency: "CHF", side: "Buy", tradeOffset: 2, settlementOffset: 4, desk: "Swiss Equities" },
  { key: "SAP", counterparty: "Deutsche Bank", quantity: 7400, price: 217.3, currency: "EUR", side: "Sell", tradeOffset: 3, settlementOffset: 2, desk: "European Equities" },
  { key: "SHEL", counterparty: "BNP Paribas", quantity: 41000, price: 27.92, currency: "GBP", side: "Sell", tradeOffset: 3, settlementOffset: 6, desk: "UK Cash Equities" },
  { key: "ES", counterparty: "Citadel Securities", quantity: 85, price: 5871.25, currency: "USD", side: "Sell", tradeOffset: 4, settlementOffset: 7, desk: "Listed Derivatives" },
  { key: "IWDA", counterparty: "Societe Generale", quantity: 16500, price: 113.1, currency: "USD", side: "Buy", tradeOffset: 4, settlementOffset: 5, desk: "ETF Trading" },
  { key: "NVDA", counterparty: "Goldman Sachs", quantity: 13400, price: 188.65, currency: "USD", side: "Buy", tradeOffset: 5, settlementOffset: 4, desk: "Equity Derivatives" },
  { key: "AAPL", counterparty: "Morgan Stanley", quantity: 7600, price: 243.8, currency: "USD", side: "Sell", tradeOffset: 6, settlementOffset: 5, desk: "Equity Sales" },
  { key: "MSFT", counterparty: "Citadel Securities", quantity: 11200, price: 439.75, currency: "USD", side: "Buy", tradeOffset: 0, settlementOffset: 3, desk: "Equity Sales" },
  { key: "ASML", counterparty: "BNP Paribas", quantity: 1500, price: 748.9, currency: "EUR", side: "Sell", tradeOffset: 1, settlementOffset: 4, desk: "European Equities" },
  { key: "BP", counterparty: "Citi Markets", quantity: 88000, price: 4.81, currency: "GBP", side: "Buy", tradeOffset: 2, settlementOffset: 5, desk: "UK Cash Equities" },
  { key: "BRN", counterparty: "Goldman Sachs", quantity: 2200, price: 79.4, currency: "USD", side: "Buy", tradeOffset: 3, settlementOffset: 8, desk: "Commodities" },
];

interface BrokerOverride {
  priceMultiplier?: number;
  quantityDelta?: number;
  quantityMissing?: boolean;
  settlementShiftDays?: number;
  counterparty?: string;
  instrument?: Instrument;
}

const OVERRIDES: Record<number, BrokerOverride> = {
  2: { priceMultiplier: 1.0042 },
  5: { quantityDelta: -500 },
  8: { settlementShiftDays: 1 },
  11: { counterparty: "Barclays Capital" },
  14: { quantityMissing: true },
  17: {
    instrument: {
      name: "Commerzbank AG",
      ticker: "CBK",
      isin: "DE000CBK1001",
      assetClass: "Equity",
    },
  },
  20: { priceMultiplier: 0.982 },
  23: { quantityDelta: -3500 },
  26: { settlementShiftDays: 2 },
  30: {
    instrument: {
      name: "Advanced Micro Devices Inc.",
      ticker: "AMD",
      isin: "US0079031078",
      assetClass: "Equity",
    },
  },
};

const DOC_FORMATS: DocumentFormat[] = [
  "PDF",
  "PDF",
  "SWIFT",
  "XLSX",
  "EML",
  "PDF",
  "CSV",
  "SWIFT",
];

function at(date: Date, hour: number, minute = 0): string {
  const copy = new Date(date);
  copy.setHours(hour, minute, 0, 0);
  return copy.toISOString();
}

function capNow(date: Date, now: Date): string {
  return new Date(Math.min(date.getTime(), now.getTime())).toISOString();
}

function fileFor(format: DocumentFormat, ref: string, ticker: string): string {
  switch (format) {
    case "PDF":
      return `${ref}_${ticker}_confirmation.pdf`;
    case "XLSX":
      return `${ref}_${ticker}_allocation.xlsx`;
    case "CSV":
      return `${ref}_${ticker}_trades.csv`;
    case "EML":
      return `${ref}_${ticker}_email.eml`;
    case "SWIFT":
      return `mt515_${ref.replace(/-/g, "")}.txt`;
    case "MSG":
      return `${ref}_${ticker}.msg`;
  }
}

interface OrphanSpec {
  instrument: Instrument;
  counterparty: string;
  quantity: number;
  price: number;
  currency: Currency;
  side: TransactionType;
  receivedOffset: number;
  settlementOffset: number;
}

const ORPHANS: OrphanSpec[] = [
  {
    instrument: CATALOG.GOOGL,
    counterparty: "Morgan Stanley",
    quantity: 14500,
    price: 328.4,
    currency: "USD",
    side: "Buy",
    receivedOffset: 1,
    settlementOffset: 4,
  },
  {
    instrument: CATALOG.META,
    counterparty: "Citadel Securities",
    quantity: 6200,
    price: 612.8,
    currency: "USD",
    side: "Sell",
    receivedOffset: 2,
    settlementOffset: 5,
  },
  {
    instrument: CATALOG.UST5Y,
    counterparty: "Barclays Capital",
    quantity: 900000,
    price: 98.7,
    currency: "USD",
    side: "Buy",
    receivedOffset: 3,
    settlementOffset: 6,
  },
  {
    instrument: CATALOG.ROG,
    counterparty: "UBS Investment Bank",
    quantity: 7200,
    price: 312.4,
    currency: "CHF",
    side: "Sell",
    receivedOffset: 4,
    settlementOffset: 7,
  },
];

export function createInitialState(now = new Date()): AppState {
  const today = startOfDay(now);

  const internalTrades: InternalTrade[] = SPECS.map((spec, index) => {
    const tradeDate = addDays(today, -spec.tradeOffset);
    return {
      id: `int-${String(index + 1).padStart(3, "0")}`,
      tradeId: `TS-2026-${1001 + index}`,
      instrument: CATALOG[spec.key],
      counterparty: spec.counterparty,
      quantity: spec.quantity,
      price: spec.price,
      currency: spec.currency,
      tradeDate: at(tradeDate, 10, (index * 7) % 60),
      settlementDate: at(addDays(today, spec.settlementOffset), 17),
      transactionType: spec.side,
      desk: spec.desk,
      trader: ["R. Sharma", "S. Kumar", "A. Tanwar", "M. Chen"][index % 4],
      createdAt: at(tradeDate, 10, (index * 7) % 60),
    };
  });

  const brokerConfirmations: BrokerConfirmation[] = [];

  SPECS.slice(0, 32).forEach((spec, index) => {
    const internal = internalTrades[index];
    const override = OVERRIDES[index] ?? {};
    const format = DOC_FORMATS[index % DOC_FORMATS.length];
    const receivedDate = addDays(today, -Math.max(0, spec.tradeOffset - (index % 2)));
    const receivedAt = capNow(
      new Date(at(receivedDate, 8 + (index % 9), (index * 11) % 60)),
      now,
    );
    const price = override.priceMultiplier
      ? Number((internal.price * override.priceMultiplier).toFixed(4))
      : internal.price;
    const quantity = override.quantityMissing
      ? 0
      : internal.quantity + (override.quantityDelta ?? 0);
    const settlementDate = override.settlementShiftDays
      ? at(
          addDays(new Date(internal.settlementDate), override.settlementShiftDays),
          17,
        )
      : internal.settlementDate;
    const instrument = override.instrument ?? internal.instrument;
    const counterparty = override.counterparty ?? internal.counterparty;
    const ref = `BRK-${String(44120 + index)}`;

    brokerConfirmations.push({
      id: `cnf-${String(index + 1).padStart(3, "0")}`,
      confirmationRef: ref,
      internalTradeId: internal.id,
      tradeId: internal.tradeId,
      instrument,
      counterparty,
      quantity,
      price,
      currency: internal.currency,
      tradeDate: internal.tradeDate,
      settlementDate,
      transactionType: internal.transactionType,
      receivedAt,
      document: {
        fileName: fileFor(format, ref, instrument.ticker),
        format,
        sizeKb: 180 + ((index * 37) % 820),
        pages: 1 + (index % 4),
        extractionConfidence: override.quantityMissing
          ? 72
          : 88 + ((index * 3) % 11),
      },
    });
  });

  ORPHANS.forEach((spec, index) => {
    const receivedDate = addDays(today, -spec.receivedOffset);
    const ref = `BRK-${String(44810 + index)}`;
    const format = DOC_FORMATS[(index + 3) % DOC_FORMATS.length];
    brokerConfirmations.push({
      id: `cnf-${900 + index}`,
      confirmationRef: ref,
      internalTradeId: null,
      tradeId: `EXT-${String(77010 + index)}`,
      instrument: spec.instrument,
      counterparty: spec.counterparty,
      quantity: spec.quantity,
      price: spec.price,
      currency: spec.currency,
      tradeDate: at(addDays(today, -spec.receivedOffset - 1), 11),
      settlementDate: at(addDays(today, spec.settlementOffset), 17),
      transactionType: spec.side,
      receivedAt: capNow(
        new Date(at(receivedDate, 9 + index, 15 + index * 9)),
        now,
      ),
      document: {
        fileName: fileFor(format, ref, spec.instrument.ticker),
        format,
        sizeKb: 210 + index * 96,
        pages: 1 + index,
        extractionConfidence: 91 + index,
      },
    });
  });

  // Build the exception queue from genuine comparison results.
  const candidates = brokerConfirmations
    .filter((confirmation) => confirmation.internalTradeId)
    .map((confirmation) => {
      const internal = internalTrades.find(
        (trade) => trade.id === confirmation.internalTradeId,
      )!;
      const match = compareTrade(internal, confirmation, DEFAULT_TOLERANCES);
      return { internal, confirmation, match };
    })
    .filter((item) => item.match.status === "exception")
    .map((item) => {
      const category = deriveCategory(item.match);
      const riskScore = computeRiskScore(
        category,
        item.match.exposureUsd,
        item.internal.settlementDate,
      );
      return { ...item, category, riskScore };
    })
    .sort((a, b) => b.riskScore - a.riskScore);

  const exceptions: ExceptionRecord[] = candidates.map((candidate, index) => {
    let status: ExceptionRecord["status"] = "open";
    let reviewer: string | null = null;
    if (index === 0) {
      status = "escalated";
      reviewer = REVIEWERS[0];
    } else if (index === 1 || index === 2) {
      status = "in_review";
      reviewer = REVIEWERS[index];
    } else if (index === 6) {
      status = "in_review";
      reviewer = REVIEWERS[3];
    } else if (index >= 7) {
      status = "resolved";
      reviewer = REVIEWERS[index % REVIEWERS.length];
    } else if (index === 3) {
      reviewer = REVIEWERS[4];
    }

    const createdDate = new Date(candidate.confirmation.receivedAt);
    createdDate.setMinutes(createdDate.getMinutes() + 25);
    const createdAt = capNow(createdDate, now);

    let resolvedAt: string | undefined;
    if (status === "resolved") {
      const resolvedDate = new Date(now);
      resolvedDate.setHours(
        resolvedDate.getHours() - (4 + (index - 7) * 7),
        (index * 13) % 60,
        0,
        0,
      );
      resolvedAt = new Date(
        Math.min(resolvedDate.getTime(), now.getTime() - 3600000),
      ).toISOString();
    }

    return {
      id: `EXC-${1001 + index}`,
      tradeId: candidate.internal.id,
      confirmationId: candidate.confirmation.id,
      category: candidate.category,
      riskScore: candidate.riskScore,
      assignedReviewer: reviewer,
      status,
      createdAt,
      updatedAt: resolvedAt ?? createdAt,
      resolvedAt,
      resolution:
        status === "resolved"
          ? index === 7
            ? "Broker reissued confirmation with corrected terms"
            : index === 8
              ? "Correction approved after broker verification"
              : "Allocation amended and independently approved"
          : undefined,
    };
  });

  // Confirmation workflow state for reconciled trades.
  const matchedTrades = brokerConfirmations
    .filter((confirmation) => confirmation.internalTradeId)
    .map((confirmation) => {
      const internal = internalTrades.find(
        (trade) => trade.id === confirmation.internalTradeId,
      )!;
      return {
        internal,
        confirmation,
        match: compareTrade(internal, confirmation, DEFAULT_TOLERANCES),
      };
    })
    .filter((item) => item.match.status === "matched")
    .sort(
      (a, b) =>
        new Date(b.internal.createdAt).getTime() -
        new Date(a.internal.createdAt).getTime(),
    );

  const confirmationStates: Record<string, ConfirmationState> = {};
  matchedTrades.forEach(({ internal }, index) => {
    let status: ConfirmationStatus = "pending_approval";
    if (index < 11) status = "generated";
    else if (index < 16) status = "approved";

    const approvalTime = new Date(now);
    approvalTime.setHours(
      approvalTime.getHours() - (2 + index * 3),
      (index * 17) % 60,
      0,
      0,
    );

    const history: ConfirmationState["history"] = [
      {
        status: "pending_approval",
        at: new Date(
          new Date(internal.settlementDate).getTime() - 36 * 3600000,
        ).toISOString(),
        by: "system",
        note: "Trade matched automatically; confirmation queued for review.",
      },
    ];

    if (status !== "pending_approval") {
      history.push({
        status: "approved",
        at: approvalTime.toISOString(),
        by: index % 2 === 0 ? DEFAULT_SETTINGS.profile.name : REVIEWERS[1],
        note: "Matched terms verified against the broker confirmation.",
      });
    }
    if (status === "generated") {
      const generatedTime = new Date(approvalTime);
      generatedTime.setMinutes(generatedTime.getMinutes() + 18);
      history.push({
        status: "generated",
        at: generatedTime.toISOString(),
        by: "system",
        note: "Confirmation letter generated and dispatched to counterparty.",
      });
    }

    confirmationStates[internal.id] = {
      tradeId: internal.id,
      status,
      approvedBy:
        status !== "pending_approval"
          ? index % 2 === 0
            ? DEFAULT_SETTINGS.profile.name
            : REVIEWERS[1]
          : undefined,
      approvedAt:
        status !== "pending_approval" ? approvalTime.toISOString() : undefined,
      generatedAt:
        status === "generated"
          ? new Date(approvalTime.getTime() + 18 * 60000).toISOString()
          : undefined,
      history,
    };
  });

  const auditSeed: Omit<AuditEvent, "id">[] = [];

  const recentDocs = [...brokerConfirmations]
    .sort(
      (a, b) =>
        new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
    )
    .slice(0, 6);

  recentDocs.forEach((confirmation, index) => {
    const uploaded = new Date(confirmation.receivedAt);
    const extracted = new Date(uploaded.getTime() + 4 * 60000);
    const matched = new Date(uploaded.getTime() + 6 * 60000);
    const trade = confirmation.internalTradeId
      ? internalTrades.find((item) => item.id === confirmation.internalTradeId)
      : undefined;
    auditSeed.push(
      {
        timestamp: uploaded.toISOString(),
        actor: "Document Intake Service",
        actorType: "system",
        tradeId: trade?.tradeId ?? confirmation.tradeId,
        eventType: "Document uploaded",
        description: `${confirmation.document.fileName} received from ${confirmation.counterparty}.`,
        newStatus: "Received",
      },
      {
        timestamp: extracted.toISOString(),
        actor: "Extraction Engine",
        actorType: "ai",
        tradeId: trade?.tradeId ?? confirmation.tradeId,
        eventType: "Extraction completed",
        description: `Extracted ${8 - (index % 2)} trade fields with ${confirmation.document.extractionConfidence}% confidence.`,
        previousStatus: "Received",
        newStatus: "Extracted",
      },
      {
        timestamp: matched.toISOString(),
        actor: "Matching Engine",
        actorType: "system",
        tradeId: trade?.tradeId ?? confirmation.tradeId,
        eventType: "Matching completed",
        description:
          "Field-level comparison completed against the internal book of record.",
        previousStatus: "Extracted",
        newStatus: trade ? "Matched" : "Unmatched",
      },
    );
  });

  candidates.slice(0, 5).forEach((candidate) => {
    const created = new Date(candidate.confirmation.receivedAt);
    created.setMinutes(created.getMinutes() + 25);
    auditSeed.push({
      timestamp: capNow(created, now),
      actor: "Matching Engine",
      actorType: "ai",
      tradeId: candidate.internal.tradeId,
      eventType: "Exception created",
      description: `${candidate.category} detected with ${candidate.match.confidence}% match confidence; risk score ${candidate.riskScore}.`,
      previousStatus: "Matching",
      newStatus: "Exception",
    });
  });

  exceptions
    .filter((item) => item.assignedReviewer && item.status !== "open")
    .slice(0, 3)
    .forEach((item) => {
      const trade = internalTrades.find((entry) => entry.id === item.tradeId);
      auditSeed.push({
        timestamp: item.updatedAt,
        actor: DEFAULT_SETTINGS.profile.name,
        actorType: "human",
        tradeId: trade?.tradeId,
        eventType: "Reviewer assigned",
        description: `${item.assignedReviewer} assigned to ${item.id} for verification.`,
        previousStatus: "Open",
        newStatus: item.status === "escalated" ? "Escalated" : "In review",
      });
    });

  matchedTrades.slice(0, 3).forEach(({ internal }) => {
    const state = confirmationStates[internal.id];
    if (!state || state.status === "pending_approval") return;
    auditSeed.push({
      timestamp: state.approvedAt ?? state.history[0].at,
      actor: state.approvedBy ?? DEFAULT_SETTINGS.profile.name,
      actorType: "human",
      tradeId: internal.tradeId,
      eventType: "Approval granted",
      description: `Matched terms approved for ${internal.tradeId}; confirmation cleared for generation.`,
      previousStatus: "Pending approval",
      newStatus: "Approved",
    });
    if (state.generatedAt) {
      auditSeed.push({
        timestamp: state.generatedAt,
        actor: "Confirmation Service",
        actorType: "system",
        tradeId: internal.tradeId,
        eventType: "Confirmation generated",
        description: `Confirmation advice generated for ${internal.counterparty}.`,
        previousStatus: "Approved",
        newStatus: "Generated",
      });
    }
  });

  const settingsUpdate = new Date(now);
  settingsUpdate.setDate(settingsUpdate.getDate() - 2);
  settingsUpdate.setHours(9, 42, 0, 0);
  auditSeed.push({
    timestamp: settingsUpdate.toISOString(),
    actor: DEFAULT_SETTINGS.profile.name,
    actorType: "human",
    eventType: "Settings updated",
    description: "Price tolerance updated from 0.05% to 0.10% by Operations Lead.",
    previousStatus: "0.05%",
    newStatus: "0.10%",
  });

  const sortedAudit = auditSeed
    .sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    )
    .map((event, index) => ({
      ...event,
      id: `AUD-${String(3001 + index).padStart(4, "0")}`,
    }))
    .reverse();

  const minutesAgo = (minutes: number) =>
    new Date(now.getTime() - minutes * 60000).toISOString();

  const notifications: AppNotification[] = [
    {
      id: "NTF-9001",
      title: "Critical exception requires escalation",
      description: `${exceptions[0]?.id ?? "EXC-1001"} on ${internalTrades.find((trade) => trade.id === exceptions[0]?.tradeId)?.tradeId ?? "a priority trade"} is approaching settlement.`,
      type: "critical",
      createdAt: minutesAgo(24),
      read: false,
      link: exceptions[0] ? `/exceptions/${exceptions[0].id}` : "/exceptions",
    },
    {
      id: "NTF-9002",
      title: "Document extraction completed",
      description: `${brokerConfirmations[0]?.document.fileName ?? "Broker confirmation"} processed with high confidence.`,
      type: "success",
      createdAt: minutesAgo(58),
      read: false,
      link: "/documents",
    },
    {
      id: "NTF-9003",
      title: "Settlement window approaching",
      description: `${exceptions.filter((item) => item.status !== "resolved").length} unresolved exceptions have settlement dates within the next five business days.`,
      type: "warning",
      createdAt: minutesAgo(95),
      read: false,
      link: "/exceptions",
    },
    {
      id: "NTF-9004",
      title: "Confirmation approved",
      description: "A matched confirmation was approved and is ready for generation.",
      type: "info",
      createdAt: minutesAgo(180),
      read: true,
      link: "/confirmations",
    },
    {
      id: "NTF-9005",
      title: "Reconciliation cycle complete",
      description: "Latest automated reconciliation cycle completed without processing errors.",
      type: "success",
      createdAt: minutesAgo(320),
      read: true,
      link: "/analytics",
    },
  ];

  return {
    version: 2,
    internalTrades,
    brokerConfirmations,
    exceptions,
    confirmationStates,
    uploadedDocuments: [],
    auditLogs: sortedAudit,
    notifications,
    settings: DEFAULT_SETTINGS,
  };
}
