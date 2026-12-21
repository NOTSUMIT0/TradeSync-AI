from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ValidationError,
)
from app.db.models import (
    Counterparty,
    ExceptionRecord,
    ExtractedTradeRecord,
    MatchResult,
    Trade,
    User,
)
from app.models.enums import (
    APPROVAL_ROLES,
    REVIEWER_ROLES,
    ApprovalStatus,
    ExceptionCategory,
    ExceptionStatus,
    MatchCategory,
    UserRole,
)
from app.schemas.exceptions import ResolveExceptionRequest
from app.services.audit import record_audit
from app.services.risk import compute_risk_assessment

MISMATCH_FIELD_TO_CATEGORY: list[tuple[str, str]] = [
    ("Instrument", ExceptionCategory.INSTRUMENT_MISMATCH.value),
    ("Counterparty", ExceptionCategory.COUNTERPARTY_MISMATCH.value),
    ("Quantity", ExceptionCategory.QUANTITY_MISMATCH.value),
    ("Price", ExceptionCategory.PRICE_MISMATCH.value),
    ("Currency", ExceptionCategory.CURRENCY_MISMATCH.value),
    ("Settlement Date", ExceptionCategory.SETTLEMENT_DATE_MISMATCH.value),
    ("Trade Date", ExceptionCategory.TRADE_DATE_MISMATCH.value),
    ("Transaction Type", ExceptionCategory.TRANSACTION_TYPE_MISMATCH.value),
    ("Trade Reference", ExceptionCategory.TRADE_REFERENCE_MISMATCH.value),
]


def derive_exception_category(
    *,
    match_category: str,
    discrepancies: list[dict[str, Any]],
    missing_fields: list[dict[str, Any]],
) -> str:
    if match_category == MatchCategory.UNMATCHED.value:
        return ExceptionCategory.UNMATCHED_CONFIRMATION.value
    if missing_fields:
        return ExceptionCategory.MISSING_TRADE_INFORMATION.value
    mismatched_fields = {
        item.get("field") for item in discrepancies if item.get("status") == "mismatch"
    }
    for field, category in MISMATCH_FIELD_TO_CATEGORY:
        if field in mismatched_fields:
            return category
    return ExceptionCategory.MISSING_TRADE_INFORMATION.value


def create_exception_for_match_result(
    db: Session, match_result: MatchResult
) -> ExceptionRecord:
    if match_result.exception_record is not None:
        return match_result.exception_record

    extracted = match_result.extracted_record
    if extracted is None:
        raise ValidationError("Match result has no extracted trade record")
    category = derive_exception_category(
        match_category=match_result.category,
        discrepancies=match_result.discrepancies or [],
        missing_fields=match_result.missing_fields or [],
    )
    exposure_usd = match_result.exposure_usd or Decimal("0")
    internal_trade = match_result.internal_trade
    settlement_date = (
        internal_trade.settlement_date
        if internal_trade is not None
        else extracted.settlement_date
    )
    risk = compute_risk_assessment(category, exposure_usd, settlement_date)

    exception = ExceptionRecord(
        match_result_id=match_result.id,
        internal_trade_id=match_result.internal_trade_id,
        extracted_record_id=match_result.extracted_record_id,
        category=category,
        status=ExceptionStatus.OPEN.value,
        risk_score=risk.score,
        risk_level=risk.level,
        priority=risk.priority,
        risk_reason=risk.reason,
        exposure_usd=exposure_usd,
        approval_status=ApprovalStatus.PENDING.value,
    )
    db.add(exception)
    db.flush()
    match_result.exception_record = exception

    if internal_trade is not None:
        internal_trade.status = "exception"

    record_audit(
        db,
        event_type="Exception created",
        entity_type="exception",
        entity_id=exception.id,
        description=(
            f"Exception created: {category} for trade "
            f"{internal_trade.trade_reference if internal_trade else 'UNMATCHED'}; "
            f"risk {risk.score} ({risk.level}, {risk.priority})."
        ),
        actor_type="system",
        trade_id=internal_trade.id if internal_trade else None,
        trade_reference=internal_trade.trade_reference if internal_trade else None,
        new_status=ExceptionStatus.OPEN.value,
        metadata={
            "match_result_id": str(match_result.id),
            "extracted_record_id": str(extracted.id),
            "document_id": str(extracted.document_id),
            "category": category,
            "risk_score": risk.score,
            "risk_level": risk.level,
            "priority": risk.priority,
            "exposure_usd": str(exposure_usd),
            "selection_reason": match_result.selection_reason,
        },
    )
    return exception


def get_exception_or_404(db: Session, exception_id: UUID) -> ExceptionRecord:
    exception = db.get(ExceptionRecord, exception_id)
    if exception is None:
        raise NotFoundError(f"Exception {exception_id} not found")
    return exception


def assign_exception(
    db: Session,
    exception: ExceptionRecord,
    *,
    reviewer_id: UUID,
    note: str | None,
    actor: User,
) -> ExceptionRecord:
    if exception.status == ExceptionStatus.RESOLVED.value:
        raise ConflictError("Resolved exceptions cannot be reassigned")
    reviewer = db.get(User, reviewer_id)
    if reviewer is None or not reviewer.is_active:
        raise ValidationError("Selected reviewer does not exist or is inactive")
    if UserRole(reviewer.role) not in REVIEWER_ROLES:
        raise ValidationError("Selected user does not have reviewer permissions")

    previous_status = exception.status
    exception.assigned_to_id = reviewer.id
    exception.assigned_to = reviewer
    exception.assigned_at = datetime.now(UTC)
    if exception.status == ExceptionStatus.OPEN.value:
        exception.status = ExceptionStatus.IN_REVIEW.value
    db.flush()

    record_audit(
        db,
        event_type="Reviewer assigned",
        entity_type="exception",
        entity_id=exception.id,
        description=(
            f"Exception {exception.id} assigned to {reviewer.full_name}."
            + (f" Note: {note}" if note else "")
        ),
        actor=actor,
        trade_id=exception.internal_trade_id,
        trade_reference=(
            exception.internal_trade.trade_reference
            if exception.internal_trade
            else None
        ),
        previous_status=previous_status,
        new_status=exception.status,
        metadata={
            "reviewer_id": str(reviewer.id),
            "reviewer_name": reviewer.full_name,
            "note": note,
        },
    )
    return exception


def approve_exception(
    db: Session,
    exception: ExceptionRecord,
    *,
    note: str | None,
    actor: User,
) -> ExceptionRecord:
    if UserRole(actor.role) not in APPROVAL_ROLES:
        raise PermissionDeniedError(
            "Only operations managers or administrators can approve exceptions"
        )
    if exception.status == ExceptionStatus.RESOLVED.value:
        raise ConflictError("Resolved exceptions cannot be approved")
    if exception.approval_status == ApprovalStatus.APPROVED.value:
        raise ConflictError("Exception has already been approved")

    previous_status = exception.status
    if exception.status == ExceptionStatus.OPEN.value:
        exception.status = ExceptionStatus.IN_REVIEW.value
    exception.approval_status = ApprovalStatus.APPROVED.value
    exception.approved_by_id = actor.id
    exception.approved_by = actor
    exception.approved_at = datetime.now(UTC)
    exception.approval_note = note
    db.flush()

    record_audit(
        db,
        event_type="Approval granted",
        entity_type="exception",
        entity_id=exception.id,
        description=(
            f"Exception {exception.id} approved by {actor.full_name}."
            + (f" Note: {note}" if note else "")
        ),
        actor=actor,
        trade_id=exception.internal_trade_id,
        trade_reference=(
            exception.internal_trade.trade_reference
            if exception.internal_trade
            else None
        ),
        previous_status=previous_status,
        new_status=exception.status,
        metadata={
            "approval_status": exception.approval_status,
            "approval_note": note,
        },
    )
    return exception


def _trade_snapshot(trade: Trade) -> dict[str, Any]:
    return {
        "trade_reference": trade.trade_reference,
        "instrument_name": trade.instrument_name,
        "instrument_ticker": trade.instrument_ticker,
        "instrument_isin": trade.instrument_isin,
        "counterparty": trade.counterparty.name if trade.counterparty else None,
        "quantity": str(trade.quantity),
        "price": str(trade.price),
        "currency": trade.currency,
        "trade_date": trade.trade_date.isoformat(),
        "settlement_date": trade.settlement_date.isoformat(),
        "transaction_type": trade.transaction_type,
    }


def _resolve_counterparty(db: Session, name: str) -> Counterparty:
    existing = db.scalar(
        select(Counterparty).where(func.lower(Counterparty.name) == name.lower())
    )
    if existing is not None:
        return existing
    counterparty = Counterparty(
        name=name,
        risk_classification="medium",
    )
    db.add(counterparty)
    db.flush()
    return counterparty


def apply_extracted_correction(
    db: Session,
    trade: Trade,
    extracted: ExtractedTradeRecord,
    actor: User,
) -> tuple[dict[str, Any], dict[str, Any]]:
    before = _trade_snapshot(trade)
    if extracted.trade_reference and extracted.trade_reference != trade.trade_reference:
        conflict = db.scalar(
            select(Trade).where(
                Trade.trade_reference == extracted.trade_reference,
                Trade.id != trade.id,
            )
        )
        if conflict is not None:
            raise ConflictError(
                "Cannot apply correction: trade reference already belongs to "
                "another internal trade"
            )
        trade.trade_reference = extracted.trade_reference
    if extracted.instrument_name:
        trade.instrument_name = extracted.instrument_name
    if extracted.instrument_ticker:
        trade.instrument_ticker = extracted.instrument_ticker
    if extracted.instrument_isin:
        trade.instrument_isin = extracted.instrument_isin
    if extracted.counterparty_name:
        trade.counterparty = _resolve_counterparty(db, extracted.counterparty_name)
        trade.counterparty_id = trade.counterparty.id
    if extracted.quantity is not None:
        trade.quantity = extracted.quantity
    if extracted.price is not None:
        trade.price = extracted.price
    if extracted.currency:
        trade.currency = extracted.currency
    if extracted.trade_date is not None:
        trade.trade_date = extracted.trade_date
    if extracted.settlement_date is not None:
        trade.settlement_date = extracted.settlement_date
    if extracted.transaction_type:
        trade.transaction_type = extracted.transaction_type
    trade.updated_by_id = actor.id
    db.flush()
    after = _trade_snapshot(trade)
    return before, after


def _refresh_trade_status(db: Session, trade: Trade) -> None:
    db.flush()
    open_count = db.scalar(
        select(func.count())
        .select_from(ExceptionRecord)
        .where(
            ExceptionRecord.internal_trade_id == trade.id,
            ExceptionRecord.status != ExceptionStatus.RESOLVED.value,
        )
    )
    if open_count == 0 and trade.status == "exception":
        trade.status = "matched"


def resolve_exception(
    db: Session,
    exception: ExceptionRecord,
    *,
    request: ResolveExceptionRequest,
    actor: User,
) -> ExceptionRecord:
    if exception.status == ExceptionStatus.RESOLVED.value:
        raise ConflictError("Exception is already resolved")

    correction_before: dict[str, Any] | None = None
    correction_after: dict[str, Any] | None = None
    if request.apply_correction:
        if UserRole(actor.role) not in APPROVAL_ROLES:
            raise PermissionDeniedError(
                "Only operations managers or administrators can apply "
                "corrections to internal trades"
            )
        if exception.approval_status != ApprovalStatus.APPROVED.value:
            raise ConflictError(
                "Exception must be approved before applying a correction"
            )
        settings = get_settings()
        if settings.require_dual_approval and exception.approved_by_id == actor.id:
            raise PermissionDeniedError(
                "Dual approval required: the approver cannot also apply the correction"
            )
        if exception.internal_trade is None:
            raise ConflictError(
                "Cannot apply correction because no internal trade is associated"
            )
        correction_before, correction_after = apply_extracted_correction(
            db,
            exception.internal_trade,
            exception.extracted_record,
            actor,
        )

    previous_status = exception.status
    exception.status = ExceptionStatus.RESOLVED.value
    exception.resolution_note = request.resolution_note
    exception.resolution_action = request.resolution_action
    exception.resolved_by_id = actor.id
    exception.resolved_by = actor
    exception.resolved_at = datetime.now(UTC)
    db.flush()

    trade = exception.internal_trade
    record_audit(
        db,
        event_type="Exception resolved",
        entity_type="exception",
        entity_id=exception.id,
        description=(
            f"Exception {exception.id} resolved by {actor.full_name} "
            f"({request.resolution_action}). Note: {request.resolution_note}"
        ),
        actor=actor,
        trade_id=exception.internal_trade_id,
        trade_reference=trade.trade_reference if trade else None,
        previous_status=previous_status,
        new_status=exception.status,
        metadata={
            "resolution_action": request.resolution_action,
            "resolution_note": request.resolution_note,
            "apply_correction": request.apply_correction,
            "approval_status": exception.approval_status,
            "approved_by_id": (
                str(exception.approved_by_id) if exception.approved_by_id else None
            ),
        },
    )
    if request.apply_correction and correction_before is not None:
        record_audit(
            db,
            event_type="Trade correction applied",
            entity_type="trade",
            entity_id=trade.id if trade else None,
            description=(
                "Approved broker-confirmation correction applied to internal "
                "trade by human reviewer."
            ),
            actor=actor,
            trade_id=trade.id if trade else None,
            trade_reference=trade.trade_reference if trade else None,
            previous_status="exception",
            new_status=trade.status if trade else None,
            metadata={
                "exception_id": str(exception.id),
                "before": correction_before,
                "after": correction_after,
            },
        )
    if trade is not None:
        _refresh_trade_status(db, trade)
    return exception
