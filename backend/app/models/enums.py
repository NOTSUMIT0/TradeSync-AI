from enum import StrEnum


class UserRole(StrEnum):
    ADMIN = "admin"
    OPS_MANAGER = "ops_manager"
    ANALYST = "analyst"
    VIEWER = "viewer"


APPROVAL_ROLES = frozenset({UserRole.ADMIN, UserRole.OPS_MANAGER})
REVIEWER_ROLES = frozenset({UserRole.ADMIN, UserRole.OPS_MANAGER, UserRole.ANALYST})
SELF_REGISTRATION_ROLES = frozenset({UserRole.ANALYST, UserRole.VIEWER})


class TransactionType(StrEnum):
    BUY = "Buy"
    SELL = "Sell"


class DocumentFormat(StrEnum):
    PDF = "PDF"
    XLSX = "XLSX"
    CSV = "CSV"
    EML = "EML"
    SWIFT = "SWIFT"
    MSG = "MSG"
    TXT = "TXT"
    IMAGE = "IMAGE"


class DocumentSourceType(StrEnum):
    INTERNAL = "internal"
    EXTERNAL = "external"


class DocumentStatus(StrEnum):
    UPLOADED = "uploaded"
    PROCESSING = "processing"
    PROCESSED = "processed"
    FAILED = "failed"


class DeletionRequestStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class DeletionEntityType(StrEnum):
    DOCUMENT = "document"
    TRADE = "trade"


class ExtractionStatus(StrEnum):
    VALID = "valid"
    INCOMPLETE = "incomplete"
    INVALID = "invalid"


class FieldStatus(StrEnum):
    MATCH = "match"
    PARTIAL = "partial"
    MISMATCH = "mismatch"
    MISSING = "missing"


class MatchCategory(StrEnum):
    EXACT = "Exact Match"
    TOLERANCE = "Tolerance Match"
    PARTIAL = "Partial Match"
    MISMATCH = "Mismatch"
    UNMATCHED = "Unmatched"


class MatchStatus(StrEnum):
    MATCHED = "matched"
    EXCEPTION = "exception"


class ExceptionCategory(StrEnum):
    PRICE_MISMATCH = "Price mismatch"
    QUANTITY_MISMATCH = "Quantity mismatch"
    SETTLEMENT_DATE_MISMATCH = "Settlement date mismatch"
    TRADE_DATE_MISMATCH = "Trade date mismatch"
    COUNTERPARTY_MISMATCH = "Counterparty mismatch"
    MISSING_TRADE_INFORMATION = "Missing trade information"
    INSTRUMENT_MISMATCH = "Instrument mismatch"
    CURRENCY_MISMATCH = "Currency mismatch"
    TRANSACTION_TYPE_MISMATCH = "Transaction type mismatch"
    TRADE_REFERENCE_MISMATCH = "Trade reference mismatch"
    UNMATCHED_CONFIRMATION = "Unmatched confirmation"


class ExceptionStatus(StrEnum):
    OPEN = "open"
    IN_REVIEW = "in_review"
    ESCALATED = "escalated"
    RESOLVED = "resolved"


class ApprovalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"


class UserApprovalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class RiskLevel(StrEnum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class Priority(StrEnum):
    P1 = "P1"
    P2 = "P2"
    P3 = "P3"
    P4 = "P4"


class ConfirmationStatus(StrEnum):
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    GENERATED = "generated"


class AuditActorType(StrEnum):
    HUMAN = "human"
    SYSTEM = "system"
    AI = "ai"
