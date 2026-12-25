from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.enums import (
    DocumentFormat,
    DocumentStatus,
    ExtractionStatus,
)
from app.schemas.trades import MatchResultRead


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    file_name: str
    format: DocumentFormat
    content_type: str | None = None
    size_bytes: int
    sha256: str
    status: DocumentStatus
    category: str | None = None
    uploaded_by_id: UUID | None = None
    page_count: int | None = None
    ocr_applied: bool
    extraction_confidence: Decimal | None = None
    error_message: str | None = None
    processed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ExtractedTradeRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    document_id: UUID
    trade_reference: str | None = None
    instrument_name: str | None = None
    instrument_ticker: str | None = None
    instrument_isin: str | None = None
    asset_class: str | None = None
    counterparty_name: str | None = None
    quantity: Decimal | None = None
    price: Decimal | None = None
    currency: str | None = None
    trade_date: date | None = None
    settlement_date: date | None = None
    transaction_type: str | None = None
    confidence: Decimal
    status: ExtractionStatus
    field_confidences: dict[str, Any]
    field_sources: dict[str, Any]
    raw_fields: dict[str, Any]
    issues: list[Any]
    missing_fields: list[str]
    validation_errors: list[str]
    created_at: datetime
    updated_at: datetime


class DocumentDetail(DocumentRead):
    extracted_records: list[ExtractedTradeRecordRead] = []
    match_results: list[MatchResultRead] = []


class ProcessDocumentRequest(BaseModel):
    internal_trade_id: UUID | None = None
    skip_matching: bool = False


class ProcessDocumentResponse(BaseModel):
    document: DocumentRead
    extractions: list[ExtractedTradeRecordRead]
    match_results: list[MatchResultRead]
    exception_ids: list[UUID]
