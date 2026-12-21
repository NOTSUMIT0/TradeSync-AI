from typing import Any
from uuid import UUID

from sqlalchemy.orm import Session

from app.db.models import AuditEvent, User
from app.models.enums import AuditActorType


def record_audit(
    db: Session,
    *,
    event_type: str,
    entity_type: str,
    entity_id: str | UUID | None,
    description: str,
    actor: User | None = None,
    actor_type: AuditActorType | str | None = None,
    trade_id: UUID | None = None,
    trade_reference: str | None = None,
    previous_status: str | None = None,
    new_status: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditEvent:
    """Add an audit event to the current transaction."""
    if actor is not None:
        resolved_actor_type = actor_type or AuditActorType.HUMAN
        actor_id = actor.id
        actor_name = actor.full_name
    else:
        resolved_actor_type = actor_type or AuditActorType.SYSTEM
        actor_id = None
        actor_name = "TradeSync System"

    event = AuditEvent(
        actor_id=actor_id,
        actor_name=actor_name,
        actor_type=str(getattr(resolved_actor_type, "value", resolved_actor_type)),
        event_type=event_type,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        trade_id=trade_id,
        trade_reference=trade_reference,
        description=description,
        previous_status=previous_status,
        new_status=new_status,
        metadata_json=metadata or {},
    )
    db.add(event)
    return event
