export type Currency = string;

export type AssetClass = string;

export type TransactionType = "Buy" | "Sell";

export type DocumentFormat =
  | "PDF"
  | "XLSX"
  | "CSV"
  | "EML"
  | "SWIFT"
  | "MSG"
  | "TXT"
  | "IMAGE";

export type DocumentSourceType = "internal" | "external";

export type DocumentStatus =
  | "uploaded"
  | "processing"
  | "processed"
  | "failed";

export type ExtractionStatus = "valid" | "incomplete" | "invalid";

export type FieldStatus = "match" | "partial" | "mismatch" | "missing";

export type MatchStatus = "matched" | "exception" | "review" | "pending";

export type MatchCategory =
  | "Exact Match"
  | "Tolerance Match"
  | "Partial Match"
  | "Mismatch"
  | "Unmatched";

export type ExceptionCategory =
  | "Price mismatch"
  | "Quantity mismatch"
  | "Settlement date mismatch"
  | "Trade date mismatch"
  | "Counterparty mismatch"
  | "Missing trade information"
  | "Instrument mismatch"
  | "Currency mismatch"
  | "Transaction type mismatch"
  | "Trade reference mismatch"
  | "Unmatched confirmation";

export type ExceptionStatus = "open" | "in_review" | "escalated" | "resolved";

export type ApprovalStatus = "pending" | "approved";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type Priority = "P1" | "P2" | "P3" | "P4";

export type UserRole = "admin" | "ops_manager" | "analyst" | "viewer";

export type UserApprovalStatus = "pending" | "approved" | "rejected";

// ---------------------------------------------------------------------------
// API DTOs (mirror backend schemas; decimals/dates arrive as strings)
// ---------------------------------------------------------------------------

export interface UserRead {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  approval_status: UserApprovalStatus;
  approved_by_id: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export type DeletionEntityType = "document" | "trade";
export type DeletionRequestStatus = "pending" | "approved" | "rejected";

export interface DeletionRequestRead {
  id: string;
  entity_type: DeletionEntityType;
  entity_id: string;
  entity_label: string;
  reason: string | null;
  status: DeletionRequestStatus;
  requested_by_id: string;
  requested_by_name: string | null;
  reviewed_by_id: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserRead;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface CounterpartyRead {
  id: string;
  name: string;
  code: string | null;
  risk_classification: string;
  country: string | null;
}

export interface TradeRead {
  id: string;
  trade_reference: string;
  instrument_name: string;
  instrument_ticker: string;
  instrument_isin: string | null;
  asset_class: string | null;
  counterparty: CounterpartyRead;
  quantity: string;
  price: string;
  currency: string;
  trade_date: string;
  settlement_date: string;
  transaction_type: TransactionType;
  desk: string | null;
  trader: string | null;
  status: string;
  created_by_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TradeCreate {
  trade_reference: string;
  instrument_name: string;
  instrument_ticker: string;
  instrument_isin?: string | null;
  asset_class?: string | null;
  counterparty: string;
  counterparty_code?: string | null;
  counterparty_risk?: string | null;
  counterparty_country?: string | null;
  quantity: string;
  price: string;
  currency: string;
  trade_date: string;
  settlement_date: string;
  transaction_type: TransactionType;
  desk?: string | null;
  trader?: string | null;
}

export interface BackendMatchField {
  field: string;
  internal_value?: unknown;
  extracted_value?: unknown;
  status: FieldStatus;
  difference?: string | null;
  method?: string;
  score?: number;
}

export interface MatchResultRead {
  id: string;
  extracted_record_id: string;
  internal_trade_id: string | null;
  exception_id: string | null;
  category: MatchCategory;
  status: "matched" | "exception";
  confidence: string;
  fields: BackendMatchField[];
  discrepancies: BackendMatchField[];
  missing_fields: BackendMatchField[];
  tolerances: Record<string, unknown>;
  selection_reason: string;
  candidates_considered: Record<string, unknown>[];
  exposure_amount: string | null;
  exposure_currency: string | null;
  exposure_usd: string | null;
  engine_version: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentRead {
  id: string;
  file_name: string;
  format: DocumentFormat;
  source_type: DocumentSourceType;
  content_type: string | null;
  size_bytes: number;
  sha256: string;
  status: DocumentStatus;
  category: string | null;
  uploaded_by_id: string | null;
  page_count: number | null;
  ocr_applied: boolean;
  extraction_confidence: string | null;
  error_message: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExtractedTradeRecordRead {
  id: string;
  document_id: string;
  trade_reference: string | null;
  instrument_name: string | null;
  instrument_ticker: string | null;
  instrument_isin: string | null;
  asset_class: string | null;
  counterparty_name: string | null;
  quantity: string | null;
  price: string | null;
  currency: string | null;
  trade_date: string | null;
  settlement_date: string | null;
  transaction_type: string | null;
  confidence: string;
  status: ExtractionStatus;
  field_confidences: Record<string, unknown>;
  field_sources: Record<string, unknown>;
  raw_fields: Record<string, unknown>;
  issues: unknown[];
  missing_fields: string[];
  validation_errors: string[];
  created_at: string;
  updated_at: string;
}

export interface DocumentDetail extends DocumentRead {
  extracted_records: ExtractedTradeRecordRead[];
  match_results: MatchResultRead[];
}

export interface ProcessDocumentResponse {
  document: DocumentRead;
  extractions: ExtractedTradeRecordRead[];
  match_results: MatchResultRead[];
  exception_ids: string[];
}

export interface DiscrepancyExplanation {
  field: string;
  explanation: string;
}

export interface ExplanationRead {
  source: "gemini" | "deterministic_fallback";
  model: string | null;
  generated_at: string;
  headline: string;
  summary: string;
  discrepancy_explanations: DiscrepancyExplanation[];
  recommended_next_steps: string[];
  confidence_note: string;
  error: string | null;
}

export interface ExceptionRead {
  id: string;
  match_result_id: string;
  internal_trade_id: string | null;
  extracted_record_id: string;
  category: ExceptionCategory;
  status: ExceptionStatus;
  risk_score: number;
  risk_level: RiskLevel;
  priority: Priority;
  risk_reason: string | null;
  exposure_usd: string;
  assigned_to_id: string | null;
  assigned_to_name: string | null;
  assigned_at: string | null;
  approval_status: ApprovalStatus;
  approved_by_id: string | null;
  approved_by_name: string | null;
  approved_at: string | null;
  approval_note: string | null;
  resolution_note: string | null;
  resolution_action: string | null;
  resolved_by_id: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  explanation: ExplanationRead | null;
  explanation_generated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExceptionDetail extends ExceptionRead {
  match_result: MatchResultRead;
  internal_trade: TradeRead | null;
  extracted_record: ExtractedTradeRecordRead;
}

export type ConfirmationStatus =
  | "pending_approval"
  | "approved"
  | "generated";

export interface ConfirmationHistoryEntry {
  status: ConfirmationStatus;
  at: string;
  by: string;
  note?: string | null;
}

export interface ConfirmationRead {
  id: string;
  trade_id: string;
  match_result_id: string | null;
  status: ConfirmationStatus;
  confirmation_reference: string | null;
  content: string | null;
  approved_by_id: string | null;
  approved_at: string | null;
  generated_by_id: string | null;
  generated_at: string | null;
  history: ConfirmationHistoryEntry[];
  created_at: string;
  updated_at: string;
}

export interface ConfirmationDetail extends ConfirmationRead {
  trade: TradeRead;
}

export interface AuditEventRead {
  id: string;
  timestamp: string;
  actor_id: string | null;
  actor_name: string;
  actor_type: "human" | "system" | "ai";
  event_type: string;
  entity_type: string;
  entity_id: string | null;
  trade_id: string | null;
  trade_reference: string | null;
  description: string;
  previous_status: string | null;
  new_status: string | null;
  metadata_json: Record<string, unknown>;
}

export interface OverviewAnalytics {
  total_documents: number;
  processed_documents: number;
  failed_documents: number;
  total_extractions: number;
  total_internal_trades: number;
  total_match_results: number;
  matched_count: number;
  unmatched_count: number;
  match_rate: number;
  pending_exceptions: number;
  resolved_exceptions: number;
  high_risk_exceptions: number;
  total_exposure_usd: string;
  average_resolution_hours: number | null;
}

export interface MatchingAnalytics {
  total_matches: number;
  by_category: Record<string, number>;
  by_status: Record<string, number>;
  average_confidence: number;
  match_rate: number;
  discrepancies_by_field: Record<string, number>;
}

export interface CounterpartyExposureAnalytics {
  counterparty: string;
  open_exceptions: number;
  exposure_usd: string;
}

export interface ExceptionAnalytics {
  total_exceptions: number;
  by_status: Record<string, number>;
  by_category: Record<string, number>;
  by_risk_level: Record<string, number>;
  by_priority: Record<string, number>;
  open_exposure_usd: string;
  average_resolution_hours: number | null;
  by_counterparty: CounterpartyExposureAnalytics[];
}

export interface AnalyticsBundle {
  overview: OverviewAnalytics;
  matching: MatchingAnalytics;
  exceptions: ExceptionAnalytics;
}

export interface PublicSettingsRead {
  matching_tolerances: {
    price_pct: string;
    quantity_units: string;
    settlement_days: number;
    trade_date_days: number;
  };
  risk_thresholds: { high: number; critical: number };
  require_dual_approval: boolean;
  max_upload_size_mb: number;
  fx_rates: Record<string, string>;
  matching_engine_version: string;
}

// ---------------------------------------------------------------------------
// View models used by the UI (derived from API DTOs)
// ---------------------------------------------------------------------------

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
  counterpartyRisk: string;
  quantity: number;
  price: number;
  currency: Currency;
  tradeDate: string;
  settlementDate: string;
  transactionType: TransactionType;
  desk: string;
  trader: string;
  createdAt: string;
  updatedAt: string;
  status: string;
}

export interface DocumentMeta {
  fileName: string;
  format: DocumentFormat;
  sizeKb: number;
  pages: number;
  extractionConfidence: number;
}

export interface ExtractedField {
  label: string;
  value: string;
  confidence: number;
}

export interface ExtractedRecordView {
  id: string;
  documentId: string;
  document: DocumentRead | null;
  tradeReference: string;
  instrumentName: string;
  instrumentTicker: string;
  instrumentIsin: string;
  assetClass: string;
  counterpartyName: string;
  quantity: number | null;
  price: number | null;
  currency: string;
  tradeDate: string;
  settlementDate: string;
  transactionType: string;
  confidence: number;
  status: ExtractionStatus;
  fields: ExtractedField[];
  missingFields: string[];
  validationErrors: string[];
  issues: unknown[];
  createdAt: string;
  updatedAt: string;
  raw: ExtractedTradeRecordRead;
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
  documentId: string;
  extractedRecordId: string;
  matchResultId: string | null;
  extractionStatus: ExtractionStatus;
  matchCategory: MatchCategory | null;
  matchStatus: "matched" | "exception" | null;
  confidence: number;
}

export interface FieldComparison {
  field: string;
  internal: string;
  broker: string;
  status: FieldStatus;
  difference?: string;
  method?: string;
  score?: number;
}

export interface MatchResult {
  id: string;
  internalTradeId: string | null;
  extractedRecordId: string;
  exceptionId: string | null;
  fields: FieldComparison[];
  confidence: number;
  status: "matched" | "exception";
  category: MatchCategory;
  discrepancies: FieldComparison[];
  missingFields: FieldComparison[];
  exposureUsd: number;
  exposureAmount: number | null;
  exposureCurrency: string | null;
  selectionReason: string;
  tolerances: Record<string, unknown>;
}

export interface ExceptionRecord {
  id: string;
  tradeId: string | null;
  confirmationId: string | null;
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
  matchResultId: string;
  extractedRecordId: string;
  internalTrade: InternalTrade | null;
  tradeRaw: TradeRead | null;
  tradeReference: string | null;
  counterpartyName: string;
  confirmation: BrokerConfirmation | null;
  extractedRecord: ExtractedRecordView | null;
  match: MatchResult;
  riskLevel: RiskLevel;
  priority: Priority;
  settlementDeadline: string;
  exposureUsd: number;
  riskReason: string | null;
  assignedToId: string | null;
  approvalStatus: ApprovalStatus;
  approvedById: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  approvalNote: string | null;
  resolutionAction: string | null;
  resolvedByName: string | null;
  explanation: ExplanationRead | null;
  explanationGeneratedAt: string | null;
}

export interface ConfirmationView {
  id: string;
  tradeId: string;
  matchResultId: string | null;
  status: ConfirmationStatus;
  confirmationReference: string | null;
  content: string | null;
  approvedBy: string | null;
  approvedById: string | null;
  approvedAt: string | null;
  generatedBy: string | null;
  generatedById: string | null;
  generatedAt: string | null;
  history: ConfirmationHistoryEntry[];
  createdAt: string;
  updatedAt: string;
  trade: InternalTrade;
  tradeRaw: TradeRead;
  confirmation: BrokerConfirmation | null;
  match: MatchResult | null;
}

export type AuditEventType = string;

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  actorId: string | null;
  actorType: "human" | "system" | "ai";
  tradeId?: string | null;
  tradeUuid?: string | null;
  entityType: string;
  entityId: string | null;
  eventType: AuditEventType;
  description: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  metadata?: Record<string, unknown>;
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

export interface ToleranceSettings {
  pricePct: number;
  quantityUnits: number;
  settlementDays: number;
  tradeDateDays: number;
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

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AppState {
  authStatus: AuthStatus;
  currentUser: UserRead | null;
  users: UserRead[];
  loading: boolean;
  error: string | null;
  serverSettings: PublicSettingsRead | null;
  trades: TradeRead[];
  documents: DocumentRead[];
  documentDetails: Record<string, DocumentDetail>;
  extractedRecords: ExtractedTradeRecordRead[];
  matchResults: MatchResultRead[];
  exceptions: ExceptionRead[];
  confirmations: ConfirmationRead[];
  auditLogs: AuditEvent[];
  analytics: AnalyticsBundle | null;
  notifications: AppNotification[];
  readNotificationIds: string[];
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
