export type Currency = "USD" | "EUR" | "GBP" | "JPY" | "CHF";

export type AssetClass =
  | "Equity"
  | "Fixed Income"
  | "ETF"
  | "Futures"
  | "FX"
  | "Commodity";

export type TransactionType = "Buy" | "Sell";

export type DocumentFormat = "PDF" | "XLSX" | "CSV" | "EML" | "SWIFT" | "MSG";

export interface Instrument {
  name: string;
  ticker: string;
  isin: string;
  assetClass: AssetClass;
}

export interface InternalTrade {
  id: string;
  tradeId: string;
  instrument: Instrument;
  counterparty: string;
  quantity: number;
  price: number;
  currency: Currency;
  tradeDate: string;
  settlementDate: string;
  transactionType: TransactionType;
  desk: string;
  trader: string;
  createdAt: string;
}

export interface DocumentMeta {
  fileName: string;
  format: DocumentFormat;
  sizeKb: number;
  pages: number;
  extractionConfidence: number;
}

export interface BrokerConfirmation {
  id: string;
  confirmationRef: string;
  internalTradeId: string | null;
  tradeId: string;
  instrument: Instrument;
  counterparty: string;
  quantity: number;
  price: number;
  currency: Currency;
  tradeDate: string;
  settlementDate: string;
  transactionType: TransactionType;
  receivedAt: string;
  document: DocumentMeta;
}

export type FieldStatus = "match" | "partial" | "mismatch" | "missing";

export interface FieldComparison {
  field: string;
  internal: string;
  broker: string;
  status: FieldStatus;
  difference?: string;
}

export type MatchStatus = "matched" | "exception" | "review" | "pending";

export interface MatchResult {
  internalTradeId: string;
  confirmationId: string;
  fields: FieldComparison[];
  confidence: number;
  status: Exclude<MatchStatus, "pending">;
  discrepancies: FieldComparison[];
  missingFields: FieldComparison[];
  exposureUsd: number;
}

export type ExceptionCategory =
  | "Price mismatch"
  | "Quantity mismatch"
  | "Settlement date mismatch"
  | "Counterparty mismatch"
  | "Missing trade information"
  | "Instrument mismatch";

export type ExceptionStatus = "open" | "in_review" | "escalated" | "resolved";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type Priority = "P1" | "P2" | "P3" | "P4";

export interface ExceptionRecord {
  id: string;
  tradeId: string;
  confirmationId: string;
  category: ExceptionCategory;
  riskScore: number;
  assignedReviewer: string | null;
  status: ExceptionStatus;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  resolution?: string;
}

export interface ExceptionView extends ExceptionRecord {
  internalTrade: InternalTrade;
  confirmation: BrokerConfirmation;
  match: MatchResult;
  riskLevel: RiskLevel;
  priority: Priority;
  settlementDeadline: string;
  exposureUsd: number;
}

export type ConfirmationStatus =
  | "pending_approval"
  | "approved"
  | "generated";

export interface ConfirmationHistoryEntry {
  status: ConfirmationStatus;
  at: string;
  by: string;
  note?: string;
}

export interface ConfirmationState {
  tradeId: string;
  status: ConfirmationStatus;
  approvedBy?: string;
  approvedAt?: string;
  generatedAt?: string;
  history: ConfirmationHistoryEntry[];
}

export interface ConfirmationView extends ConfirmationState {
  trade: InternalTrade;
  confirmation: BrokerConfirmation;
  match: MatchResult;
}

export type AuditEventType =
  | "Document uploaded"
  | "Extraction completed"
  | "Matching initiated"
  | "Matching completed"
  | "Exception created"
  | "Reviewer assigned"
  | "Approval granted"
  | "Exception resolved"
  | "Exception escalated"
  | "Confirmation generated"
  | "Settings updated"
  | "Broker verification requested"
  | "Manual match linked";

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  actorType: "human" | "system" | "ai";
  tradeId?: string;
  eventType: AuditEventType;
  description: string;
  previousStatus?: string;
  newStatus?: string;
}

export type NotificationType = "info" | "success" | "warning" | "critical";

export interface AppNotification {
  id: string;
  title: string;
  description: string;
  type: NotificationType;
  createdAt: string;
  read: boolean;
  link?: string;
}

export type PipelineStageStatus = "complete" | "active" | "pending";

export interface PipelineStage {
  label: string;
  status: PipelineStageStatus;
  detail?: string;
}

export interface ExtractedField {
  label: string;
  value: string;
  confidence: number;
}

export interface UploadedDocument {
  id: string;
  fileName: string;
  format: DocumentFormat;
  sizeKb: number;
  uploadedAt: string;
  uploadedBy: string;
  status: "processing" | "processed" | "failed";
  category: string;
  confidence: number;
  pipeline: PipelineStage[];
  extractedFields: ExtractedField[];
}

export interface ToleranceSettings {
  pricePct: number;
  quantityUnits: number;
  settlementDays: number;
}

export interface RiskThresholds {
  high: number;
  critical: number;
}

export interface AppSettings {
  profile: {
    name: string;
    email: string;
    role: string;
    team: string;
  };
  notifications: {
    exceptionAlerts: boolean;
    documentProcessing: boolean;
    dailyDigest: boolean;
    email: boolean;
    desktop: boolean;
  };
  riskThresholds: RiskThresholds;
  tolerances: ToleranceSettings;
  workflow: {
    autoAssign: boolean;
    requireDualApproval: boolean;
    autoEscalateHours: number;
  };
  application: {
    density: "comfortable" | "compact";
    animations: boolean;
  };
}

export interface AppState {
  version: number;
  internalTrades: InternalTrade[];
  brokerConfirmations: BrokerConfirmation[];
  exceptions: ExceptionRecord[];
  confirmationStates: Record<string, ConfirmationState>;
  uploadedDocuments: UploadedDocument[];
  auditLogs: AuditEvent[];
  notifications: AppNotification[];
  settings: AppSettings;
}

export interface DashboardKpis {
  totalProcessed: number;
  matched: number;
  unmatched: number;
  pendingExceptions: number;
  matchRate: number;
  highRisk: number;
  resolvedExceptions: number;
  averageResolutionHours: number | null;
}
