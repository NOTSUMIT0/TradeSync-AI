from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import ConfirmationStatus
from app.schemas.trades import TradeRead


class ConfirmationCreateRequest(BaseModel):
    trade_id: UUID
    match_result_id: UUID | None = None


class ConfirmationActionRequest(BaseModel):
    note: str | None = Field(default=None, max_length=1000)


class ConfirmationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    trade_id: UUID
    match_result_id: UUID | None = None
    status: ConfirmationStatus
    confirmation_reference: str | None = None
    content: str | None = None
    approved_by_id: UUID | None = None
    approved_at: datetime | None = None
    generated_by_id: UUID | None = None
    generated_at: datetime | None = None
    history: list[Any]
    created_at: datetime
    updated_at: datetime


class ConfirmationDetail(ConfirmationRead):
    trade: TradeRead
