from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    ApprovalStatus,
    ExceptionCategory,
    ExceptionStatus,
    Priority,
    RiskLevel,
)
from app.schemas.documents import ExtractedTradeRecordRead
from app.schemas.explanations import ExplanationRead
from app.schemas.trades import MatchResultRead, TradeRead


class ExceptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    match_result_id: UUID
    internal_trade_id: UUID | None = None
    extracted_record_id: UUID
    category: ExceptionCategory
    status: ExceptionStatus
    risk_score: int
    risk_level: RiskLevel
    priority: Priority
    risk_reason: str | None = None
    exposure_usd: Decimal
    assigned_to_id: UUID | None = None
    assigned_to_name: str | None = None
    assigned_at: datetime | None = None
    approval_status: ApprovalStatus
    approved_by_id: UUID | None = None
    approved_by_name: str | None = None
    approved_at: datetime | None = None
    approval_note: str | None = None
    resolution_note: str | None = None
    resolution_action: str | None = None
    resolved_by_id: UUID | None = None
    resolved_by_name: str | None = None
    resolved_at: datetime | None = None
    explanation: ExplanationRead | None = None
    explanation_generated_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ExceptionDetail(ExceptionRead):
    match_result: MatchResultRead
    internal_trade: TradeRead | None = None
    extracted_record: ExtractedTradeRecordRead


class AssignExceptionRequest(BaseModel):
    reviewer_id: UUID
    note: str | None = Field(default=None, max_length=1000)


class ApproveExceptionRequest(BaseModel):
    note: str | None = Field(default=None, max_length=1000)


class ResolveExceptionRequest(BaseModel):
    resolution_note: str = Field(min_length=1, max_length=2000)
    resolution_action: str = Field(default="accepted", max_length=64)
    apply_correction: bool = False
