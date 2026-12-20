from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import AuditEvent, User
from app.db.session import get_db
from app.schemas.audit import AuditEventRead
from app.schemas.common import PaginatedResponse

router = APIRouter(prefix="/audit-logs")


@router.get("", response_model=PaginatedResponse[AuditEventRead])
def list_audit_logs(
    actor_id: UUID | None = Query(default=None),
    actor_name: str | None = Query(default=None),
    event_type: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    trade_id: UUID | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> PaginatedResponse[AuditEventRead]:
    filters = []
    if actor_id:
        filters.append(AuditEvent.actor_id == actor_id)
    if actor_name:
        filters.append(AuditEvent.actor_name.ilike(f"%{actor_name.strip()}%"))
    if event_type:
        filters.append(AuditEvent.event_type == event_type)
    if entity_type:
        filters.append(AuditEvent.entity_type == entity_type)
    if entity_id:
        filters.append(AuditEvent.entity_id == entity_id)
    if trade_id:
        filters.append(AuditEvent.trade_id == trade_id)
    if date_from:
        filters.append(AuditEvent.timestamp >= date_from)
    if date_to:
        filters.append(AuditEvent.timestamp <= date_to)

    base = select(AuditEvent)
    count_query = select(func.count(AuditEvent.id))
    for condition in filters:
        base = base.where(condition)
        count_query = count_query.where(condition)
    total = db.scalar(count_query) or 0
    events = list(
        db.scalars(
            base.order_by(AuditEvent.timestamp.desc(), AuditEvent.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return PaginatedResponse[AuditEventRead](
        items=[AuditEventRead.model_validate(event) for event in events],
        total=total,
        page=page,
        page_size=page_size,
    )
