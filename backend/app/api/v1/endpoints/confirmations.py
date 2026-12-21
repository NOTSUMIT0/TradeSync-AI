from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_approver, require_reviewer
from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.db.models import ConfirmationRecord, MatchResult, Trade, User
from app.db.session import get_db
from app.models.enums import ConfirmationStatus
from app.schemas.common import PaginatedResponse
from app.schemas.confirmations import (
    ConfirmationActionRequest,
    ConfirmationCreateRequest,
    ConfirmationDetail,
    ConfirmationRead,
)
from app.services.audit import record_audit

router = APIRouter(prefix="/confirmations")


def _history_entry(
    status_value: str, by: str, note: str | None = None
) -> dict[str, str | None]:
    return {
        "status": status_value,
        "at": datetime.now(UTC).isoformat(),
        "by": by,
        "note": note,
    }


def _get_confirmation_or_404(db: Session, confirmation_id: UUID) -> ConfirmationRecord:
    confirmation = db.scalar(
        select(ConfirmationRecord)
        .options(joinedload(ConfirmationRecord.trade).joinedload(Trade.counterparty))
        .where(ConfirmationRecord.id == confirmation_id)
    )
    if confirmation is None:
        raise NotFoundError(f"Confirmation {confirmation_id} not found")
    return confirmation


@router.get("", response_model=PaginatedResponse[ConfirmationRead])
def list_confirmations(
    confirmation_status: str | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedResponse[ConfirmationRead]:
    base = select(ConfirmationRecord)
    count_query = select(func.count(ConfirmationRecord.id))
    if confirmation_status:
        base = base.where(ConfirmationRecord.status == confirmation_status)
        count_query = count_query.where(
            ConfirmationRecord.status == confirmation_status
        )
    total = db.scalar(count_query) or 0
    confirmations = list(
        db.scalars(
            base.order_by(ConfirmationRecord.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return PaginatedResponse[ConfirmationRead](
        items=[
            ConfirmationRead.model_validate(confirmation)
            for confirmation in confirmations
        ],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{confirmation_id}", response_model=ConfirmationDetail)
def get_confirmation(
    confirmation_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ConfirmationRecord:
    return _get_confirmation_or_404(db, confirmation_id)


@router.post("", response_model=ConfirmationRead, status_code=status.HTTP_201_CREATED)
def create_confirmation(
    payload: ConfirmationCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> ConfirmationRecord:
    trade = db.scalar(
        select(Trade)
        .options(joinedload(Trade.counterparty))
        .where(Trade.id == payload.trade_id)
    )
    if trade is None:
        raise NotFoundError(f"Trade {payload.trade_id} not found")
    existing = db.scalar(
        select(ConfirmationRecord).where(ConfirmationRecord.trade_id == trade.id)
    )
    if existing is not None:
        raise ConflictError("A confirmation record already exists for this trade")
    if payload.match_result_id:
        match_result = db.get(MatchResult, payload.match_result_id)
        if match_result is None:
            raise NotFoundError(f"Match result {payload.match_result_id} not found")
        if match_result.internal_trade_id != trade.id:
            raise ValidationError("Match result does not belong to the selected trade")
    confirmation = ConfirmationRecord(
        trade_id=trade.id,
        match_result_id=payload.match_result_id,
        status=ConfirmationStatus.PENDING_APPROVAL.value,
        history=[
            _history_entry(
                ConfirmationStatus.PENDING_APPROVAL.value,
                current_user.full_name,
                "Confirmation record created",
            )
        ],
    )
    db.add(confirmation)
    db.flush()
    record_audit(
        db,
        event_type="Confirmation created",
        entity_type="confirmation",
        entity_id=confirmation.id,
        description=(
            f"Confirmation record created for trade {trade.trade_reference} "
            "and awaiting approval."
        ),
        actor=current_user,
        trade_id=trade.id,
        trade_reference=trade.trade_reference,
        new_status=confirmation.status,
    )
    db.commit()
    return confirmation


@router.post("/{confirmation_id}/approve", response_model=ConfirmationRead)
def approve_confirmation(
    confirmation_id: UUID,
    payload: ConfirmationActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
) -> ConfirmationRecord:
    confirmation = _get_confirmation_or_404(db, confirmation_id)
    if confirmation.status != ConfirmationStatus.PENDING_APPROVAL.value:
        raise ConflictError("Only confirmations pending approval can be approved")
    previous_status = confirmation.status
    confirmation.status = ConfirmationStatus.APPROVED.value
    confirmation.approved_by_id = current_user.id
    confirmation.approved_at = datetime.now(UTC)
    history = list(confirmation.history or [])
    history.append(
        _history_entry(
            ConfirmationStatus.APPROVED.value,
            current_user.full_name,
            payload.note,
        )
    )
    confirmation.history = history
    db.flush()
    record_audit(
        db,
        event_type="Approval granted",
        entity_type="confirmation",
        entity_id=confirmation.id,
        description=(
            f"Confirmation for trade {confirmation.trade.trade_reference} "
            f"approved by {current_user.full_name}."
        ),
        actor=current_user,
        trade_id=confirmation.trade_id,
        trade_reference=confirmation.trade.trade_reference,
        previous_status=previous_status,
        new_status=confirmation.status,
        metadata={"note": payload.note},
    )
    db.commit()
    return confirmation


@router.post("/{confirmation_id}/generate", response_model=ConfirmationRead)
def generate_confirmation(
    confirmation_id: UUID,
    payload: ConfirmationActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> ConfirmationRecord:
    confirmation = _get_confirmation_or_404(db, confirmation_id)
    if confirmation.status != ConfirmationStatus.APPROVED.value:
        raise ConflictError("Confirmation must be approved before it can be generated")
    trade = confirmation.trade
    previous_status = confirmation.status
    confirmation.status = ConfirmationStatus.GENERATED.value
    confirmation.confirmation_reference = f"CONF-{str(confirmation.id)[:8].upper()}"
    confirmation.content = (
        f"TRADE CONFIRMATION {confirmation.confirmation_reference}\n"
        f"Trade reference: {trade.trade_reference}\n"
        f"Instrument: {trade.instrument_name} ({trade.instrument_ticker})\n"
        f"Counterparty: {trade.counterparty.name}\n"
        f"Side: {trade.transaction_type}\n"
        f"Quantity: {trade.quantity}\n"
        f"Price: {trade.price} {trade.currency}\n"
        f"Trade date: {trade.trade_date.isoformat()}\n"
        f"Settlement date: {trade.settlement_date.isoformat()}\n"
        "Approved by: "
        f"{confirmation.approved_by.full_name if confirmation.approved_by else 'N/A'}\n"
    )
    confirmation.generated_by_id = current_user.id
    confirmation.generated_at = datetime.now(UTC)
    history = list(confirmation.history or [])
    history.append(
        _history_entry(
            ConfirmationStatus.GENERATED.value,
            current_user.full_name,
            payload.note,
        )
    )
    confirmation.history = history
    db.flush()
    record_audit(
        db,
        event_type="Confirmation generated",
        entity_type="confirmation",
        entity_id=confirmation.id,
        description=(
            f"Confirmation {confirmation.confirmation_reference} generated for "
            f"trade {trade.trade_reference}."
        ),
        actor=current_user,
        trade_id=trade.id,
        trade_reference=trade.trade_reference,
        previous_status=previous_status,
        new_status=confirmation.status,
        metadata={
            "confirmation_reference": confirmation.confirmation_reference,
            "note": payload.note,
        },
    )
    db.commit()
    return confirmation
