from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.enums import AuditActorType


class AuditEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    timestamp: datetime
    actor_id: UUID | None = None
    actor_name: str
    actor_type: AuditActorType
    event_type: str
    entity_type: str
    entity_id: str | None = None
    trade_id: UUID | None = None
    trade_reference: str | None = None
    description: str
    previous_status: str | None = None
    new_status: str | None = None
    metadata_json: dict[str, Any] = {}
