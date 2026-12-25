from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_reviewer
from app.core.errors import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ValidationError,
)
from app.db.models import (
    AuditEvent,
    ConfirmationRecord,
    Counterparty,
    ExceptionRecord,
    MatchResult,
    Trade,
    User,
)
from app.db.session import get_db
from app.models import APPROVAL_ROLES, UserRole
from app.schemas.common import PaginatedResponse
from app.schemas.trades import (
    MatchRequest,
    MatchResultRead,
    TradeCreate,
    TradeRead,
)
from app.services.audit import record_audit
from app.services.matching_service import (
    get_extracted_record_or_404,
    run_matching_for_extracted_record,
)

router = APIRouter(prefix="/trades")


@router.get("", response_model=PaginatedResponse[TradeRead])
def list_trades(
    q: str | None = Query(default=None),
    counterparty: str | None = Query(default=None),
    trade_status: str | None = Query(default=None, alias="status"),
    currency: str | None = Query(default=None),
    transaction_type: str | None = Query(default=None),
    asset_class: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedResponse[TradeRead]:
    filters = []
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            Trade.trade_reference.ilike(pattern)
            | Trade.instrument_name.ilike(pattern)
            | Trade.instrument_ticker.ilike(pattern)
            | Counterparty.name.ilike(pattern)
        )
    if counterparty:
        filters.append(func.lower(Counterparty.name) == counterparty.strip().lower())
    if trade_status:
        filters.append(Trade.status == trade_status)
    if currency:
        filters.append(Trade.currency == currency.strip().upper())
    if transaction_type:
        filters.append(Trade.transaction_type == transaction_type)
    if asset_class:
        filters.append(Trade.asset_class == asset_class)

    base_query = select(Trade).join(Trade.counterparty)
    count_query = select(func.count(Trade.id)).join(Trade.counterparty)
    for condition in filters:
        base_query = base_query.where(condition)
        count_query = count_query.where(condition)

    total = db.scalar(count_query) or 0
    trades = list(
        db.scalars(
            base_query.options(joinedload(Trade.counterparty))
            .order_by(Trade.created_at.desc(), Trade.trade_reference)
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return PaginatedResponse[TradeRead](
        items=[TradeRead.model_validate(trade) for trade in trades],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{trade_id}", response_model=TradeRead)
def get_trade(
    trade_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Trade:
    trade = db.scalar(
        select(Trade)
        .options(joinedload(Trade.counterparty))
        .where(Trade.id == trade_id)
    )
    if trade is None:
        raise NotFoundError(f"Trade {trade_id} not found")
    return trade


def _resolve_counterparty(db: Session, payload: TradeCreate) -> Counterparty:
    name = " ".join(payload.counterparty.split())
    existing = db.scalar(
        select(Counterparty).where(func.lower(Counterparty.name) == name.lower())
    )
    if existing is not None:
        if payload.counterparty_code and existing.code is None:
            existing.code = payload.counterparty_code
        return existing
    if payload.counterparty_code:
        code_owner = db.scalar(
            select(Counterparty).where(Counterparty.code == payload.counterparty_code)
        )
        if code_owner is not None:
            raise ConflictError(
                "Counterparty code is already assigned to another counterparty"
            )
    counterparty = Counterparty(
        name=name,
        code=payload.counterparty_code,
        risk_classification=payload.counterparty_risk or "medium",
        country=payload.counterparty_country,
    )
    db.add(counterparty)
    db.flush()
    return counterparty


@router.post("", response_model=TradeRead, status_code=status.HTTP_201_CREATED)
def create_trade(
    payload: TradeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> Trade:
    existing = db.scalar(
        select(Trade).where(
            func.lower(Trade.trade_reference) == payload.trade_reference.lower()
        )
    )
    if existing is not None:
        raise ConflictError(
            f"Trade reference '{payload.trade_reference}' already exists"
        )
    counterparty = _resolve_counterparty(db, payload)
    trade = Trade(
        trade_reference=payload.trade_reference,
        instrument_name=payload.instrument_name,
        instrument_ticker=payload.instrument_ticker,
        instrument_isin=payload.instrument_isin,
        asset_class=payload.asset_class,
        counterparty_id=counterparty.id,
        counterparty=counterparty,
        quantity=payload.quantity,
        price=payload.price,
        currency=payload.currency,
        trade_date=payload.trade_date,
        settlement_date=payload.settlement_date,
        transaction_type=payload.transaction_type.value,
        desk=payload.desk,
        trader=payload.trader,
        status="pending",
        created_by_id=current_user.id,
    )
    db.add(trade)
    db.flush()
    record_audit(
        db,
        event_type="Trade created",
        entity_type="trade",
        entity_id=trade.id,
        description=(
            f"Internal trade {trade.trade_reference} created for {counterparty.name}."
        ),
        actor=current_user,
        trade_id=trade.id,
        trade_reference=trade.trade_reference,
        new_status=trade.status,
        metadata={
            "instrument": trade.instrument_name,
            "counterparty": counterparty.name,
            "quantity": str(trade.quantity),
            "price": str(trade.price),
            "currency": trade.currency,
        },
    )
    db.commit()
    return trade


@router.delete("/{trade_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_trade(
    trade_id: UUID,
    confirm_reference: str = Query(min_length=1),
    reason: str | None = Query(default=None, max_length=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> None:
    """Delete an incorrectly ingested trade record with audit trail preservation.

    Reviewers can remove pending records. Already processed records (matched,
    exception or with a confirmation) require an operations manager or admin
    and the caller must confirm the exact trade reference.
    """
    trade = db.scalar(
        select(Trade)
        .options(joinedload(Trade.counterparty))
        .where(Trade.id == trade_id)
    )
    if trade is None:
        raise NotFoundError(f"Trade {trade_id} not found")

    if confirm_reference.strip().lower() != trade.trade_reference.strip().lower():
        raise ValidationError(
            "Confirmation reference does not match the trade reference"
        )

    match_results = list(
        db.scalars(
            select(MatchResult).where(MatchResult.internal_trade_id == trade.id)
        ).all()
    )
    confirmations = list(
        db.scalars(
            select(ConfirmationRecord).where(ConfirmationRecord.trade_id == trade.id)
        ).all()
    )
    is_processed = (
        trade.status != "pending" or bool(match_results) or bool(confirmations)
    )
    if is_processed and UserRole(current_user.role) not in APPROVAL_ROLES:
        raise PermissionDeniedError(
            "Processed trades can only be deleted by an operations manager or "
            "administrator"
        )

    match_ids = [match.id for match in match_results]
    exception_filter = ExceptionRecord.internal_trade_id == trade.id
    if match_ids:
        exception_filter = or_(
            exception_filter, ExceptionRecord.match_result_id.in_(match_ids)
        )
    exceptions = list(
        db.scalars(select(ExceptionRecord).where(exception_filter)).all()
    )

    # Confirmation references both trade and match result; remove it first so
    # the match result can be detached safely.
    for confirmation in confirmations:
        db.delete(confirmation)
    db.flush()
    for exception in exceptions:
        db.delete(exception)
    db.flush()
    # Remove match results linked to the deleted trade so the extracted record
    # is released back into the unmatched pool.
    for match_result in match_results:
        db.delete(match_result)
    db.flush()

    # Preserve historical audit events but detach the foreign key before the
    # trade row is removed. The trade ID remains in the event description and
    # metadata of the new deletion event.
    for event in db.scalars(
        select(AuditEvent).where(AuditEvent.trade_id == trade.id)
    ).all():
        event.trade_id = None

    trade_reference = trade.trade_reference
    trade_uuid = str(trade.id)
    previous_status = trade.status
    metadata = {
        "deleted_trade_id": trade_uuid,
        "trade_reference": trade_reference,
        "instrument": trade.instrument_name,
        "counterparty": trade.counterparty.name if trade.counterparty else None,
        "previous_status": previous_status,
        "confirmations_deleted": len(confirmations),
        "match_results_deleted": len(match_results),
        "exceptions_deleted": len(exceptions),
    }
    if reason:
        metadata["reason"] = reason.strip()

    db.delete(trade)
    db.flush()
    record_audit(
        db,
        event_type="Trade deleted",
        entity_type="trade",
        entity_id=trade_uuid,
        description=(
            f"Trade {trade_reference} ({trade_uuid}) deleted by "
            f"{current_user.full_name}."
        ),
        actor=current_user,
        trade_id=None,
        trade_reference=trade_reference,
        previous_status=previous_status,
        new_status="deleted",
        metadata=metadata,
    )
    db.commit()


@router.post("/match", response_model=MatchResultRead)
def match_trade(
    payload: MatchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> MatchResultRead:
    extracted_record = get_extracted_record_or_404(db, payload.extracted_record_id)
    match_result, _exception = run_matching_for_extracted_record(
        db,
        extracted_record,
        actor=current_user,
        forced_internal_trade_id=payload.internal_trade_id,
    )
    db.commit()
    return MatchResultRead.model_validate(match_result)
