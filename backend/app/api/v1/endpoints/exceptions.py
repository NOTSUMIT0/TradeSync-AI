from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_approver, require_reviewer
from app.db.models import ExceptionRecord, Trade, User
from app.db.session import get_db
from app.schemas.common import PaginatedResponse
from app.schemas.documents import ExtractedTradeRecordRead
from app.schemas.exceptions import (
    ApproveExceptionRequest,
    AssignExceptionRequest,
    ExceptionDetail,
    ExceptionRead,
    ResolveExceptionRequest,
)
from app.schemas.explanations import ExplanationRead
from app.schemas.trades import MatchResultRead, TradeRead
from app.services.audit import record_audit
from app.services.exception_service import (
    approve_exception,
    assign_exception,
    get_exception_or_404,
    resolve_exception,
)
from app.services.llm_explanation_service import generate_exception_explanation

router = APIRouter(prefix="/exceptions")


def _exception_query():
    return select(ExceptionRecord).options(
        joinedload(ExceptionRecord.assigned_to),
        joinedload(ExceptionRecord.approved_by),
        joinedload(ExceptionRecord.resolved_by),
    )


@router.get("", response_model=PaginatedResponse[ExceptionRead])
def list_exceptions(
    q: str | None = Query(default=None),
    exception_status: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    risk_level: str | None = Query(default=None),
    priority: str | None = Query(default=None),
    assigned_to_id: UUID | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedResponse[ExceptionRead]:
    base = _exception_query()
    count_query = select(func.count(ExceptionRecord.id))
    if q:
        pattern = f"%{q.strip()}%"
        base = base.outerjoin(ExceptionRecord.internal_trade)
        count_query = count_query.outerjoin(ExceptionRecord.internal_trade)
        condition = ExceptionRecord.category.ilike(
            pattern
        ) | Trade.trade_reference.ilike(pattern)
        base = base.where(condition)
        count_query = count_query.where(condition)
    if exception_status:
        base = base.where(ExceptionRecord.status == exception_status)
        count_query = count_query.where(ExceptionRecord.status == exception_status)
    if category:
        base = base.where(ExceptionRecord.category == category)
        count_query = count_query.where(ExceptionRecord.category == category)
    if risk_level:
        base = base.where(ExceptionRecord.risk_level == risk_level)
        count_query = count_query.where(ExceptionRecord.risk_level == risk_level)
    if priority:
        base = base.where(ExceptionRecord.priority == priority)
        count_query = count_query.where(ExceptionRecord.priority == priority)
    if assigned_to_id:
        base = base.where(ExceptionRecord.assigned_to_id == assigned_to_id)
        count_query = count_query.where(
            ExceptionRecord.assigned_to_id == assigned_to_id
        )

    total = db.scalar(count_query) or 0
    exceptions = list(
        db.scalars(
            base.order_by(
                ExceptionRecord.risk_score.desc(),
                ExceptionRecord.created_at.desc(),
                ExceptionRecord.id,
            )
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return PaginatedResponse[ExceptionRead](
        items=[ExceptionRead.model_validate(exception) for exception in exceptions],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{exception_id}", response_model=ExceptionDetail)
def get_exception(
    exception_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ExceptionDetail:
    exception = db.scalar(
        select(ExceptionRecord)
        .options(
            joinedload(ExceptionRecord.match_result),
            joinedload(ExceptionRecord.extracted_record),
            joinedload(ExceptionRecord.internal_trade).joinedload(Trade.counterparty),
            joinedload(ExceptionRecord.assigned_to),
            joinedload(ExceptionRecord.approved_by),
            joinedload(ExceptionRecord.resolved_by),
        )
        .where(ExceptionRecord.id == exception_id)
    )
    if exception is None:
        raise_get_not_found(exception_id)
    return ExceptionDetail(
        **ExceptionRead.model_validate(exception).model_dump(),
        match_result=MatchResultRead.model_validate(exception.match_result),
        internal_trade=(
            TradeRead.model_validate(exception.internal_trade)
            if exception.internal_trade is not None
            else None
        ),
        extracted_record=ExtractedTradeRecordRead.model_validate(
            exception.extracted_record
        ),
    )


@router.post("/{exception_id}/explanation", response_model=ExplanationRead)
def generate_explanation_endpoint(
    exception_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> ExplanationRead:
    exception = db.scalar(
        select(ExceptionRecord)
        .options(
            joinedload(ExceptionRecord.match_result),
            joinedload(ExceptionRecord.extracted_record),
            joinedload(ExceptionRecord.internal_trade).joinedload(Trade.counterparty),
        )
        .where(ExceptionRecord.id == exception_id)
    )
    if exception is None:
        raise_get_not_found(exception_id)
    explanation = generate_exception_explanation(exception)
    exception.explanation = explanation.model_dump(mode="json")
    exception.explanation_generated_at = explanation.generated_at
    record_audit(
        db,
        event_type="Explanation generated",
        entity_type="exception",
        entity_id=exception.id,
        description=(
            f"Explanation generated for exception {exception.id} using "
            f"{explanation.source}."
        ),
        actor=current_user,
        trade_id=exception.internal_trade_id,
        trade_reference=(
            exception.internal_trade.trade_reference
            if exception.internal_trade
            else None
        ),
        metadata={
            "source": explanation.source,
            "model": explanation.model,
            "error": explanation.error,
        },
    )
    db.commit()
    return explanation


def raise_get_not_found(exception_id: UUID) -> None:
    from app.core.errors import NotFoundError

    raise NotFoundError(f"Exception {exception_id} not found")


@router.post("/{exception_id}/assign", response_model=ExceptionRead)
def assign_exception_endpoint(
    exception_id: UUID,
    payload: AssignExceptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> ExceptionRecord:
    exception = get_exception_or_404(db, exception_id)
    exception = assign_exception(
        db,
        exception,
        reviewer_id=payload.reviewer_id,
        note=payload.note,
        actor=current_user,
    )
    db.commit()
    return exception


@router.post("/{exception_id}/approve", response_model=ExceptionRead)
def approve_exception_endpoint(
    exception_id: UUID,
    payload: ApproveExceptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
) -> ExceptionRecord:
    exception = get_exception_or_404(db, exception_id)
    exception = approve_exception(db, exception, note=payload.note, actor=current_user)
    db.commit()
    return exception


@router.post("/{exception_id}/resolve", response_model=ExceptionRead)
def resolve_exception_endpoint(
    exception_id: UUID,
    payload: ResolveExceptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
) -> ExceptionRecord:
    exception = get_exception_or_404(db, exception_id)
    exception = resolve_exception(db, exception, request=payload, actor=current_user)
    db.commit()
    return exception
