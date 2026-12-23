from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_reviewer
from app.core.errors import ConflictError, NotFoundError
from app.db.models import Counterparty, Trade, User
from app.db.session import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.deletions import DeletionRequestCreate, DeletionRequestRead
from app.schemas.trades import (
    MatchRequest,
    MatchResultRead,
    TradeCreate,
    TradeRead,
)
from app.services.audit import record_audit
from app.services.deletion_service import request_trade_deletion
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
    filters = [Trade.deleted_at.is_(None)]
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
        .where(Trade.id == trade_id, Trade.deleted_at.is_(None))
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


@router.post("/{trade_id}/deletion-request", response_model=DeletionRequestRead)
def request_trade_deletion_endpoint(
    trade_id: UUID,
    payload: DeletionRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
):
    request = request_trade_deletion(db, trade_id, payload, current_user)
    db.commit()
    return request
