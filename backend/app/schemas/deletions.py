from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import DeletionEntityType, DeletionRequestStatus


class DeletionRequestCreate(BaseModel):
    reason: str | None = Field(default=None, max_length=1000)


class DeletionReviewRequest(BaseModel):
    note: str | None = Field(default=None, max_length=1000)


class DeletionRequestRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    entity_type: DeletionEntityType
    entity_id: UUID
    entity_label: str
    reason: str | None = None
    status: DeletionRequestStatus
    requested_by_id: UUID
    requested_by_name: str | None = None
    reviewed_by_id: UUID | None = None
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None = None
    review_note: str | None = None
    created_at: datetime
    updated_at: datetime
