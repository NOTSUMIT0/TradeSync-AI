from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from app.models.enums import MatchCategory, MatchStatus, TransactionType


class CounterpartyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    code: str | None = None
    risk_classification: str
    country: str | None = None


class TradeCreate(BaseModel):
    trade_reference: str = Field(min_length=1, max_length=128)
    instrument_name: str = Field(min_length=1, max_length=255)
    instrument_ticker: str = Field(min_length=1, max_length=64)
    instrument_isin: str | None = Field(default=None, max_length=32)
    asset_class: str | None = Field(default=None, max_length=32)
    counterparty: str = Field(min_length=1, max_length=255)
    counterparty_code: str | None = Field(default=None, max_length=64)
    counterparty_risk: str | None = Field(default=None, max_length=32)
    counterparty_country: str | None = Field(default=None, max_length=64)
    quantity: Decimal = Field(gt=0, max_digits=24, decimal_places=6)
    price: Decimal = Field(gt=0, max_digits=24, decimal_places=8)
    currency: str = Field(min_length=3, max_length=3)
    trade_date: date
    settlement_date: date
    transaction_type: TransactionType
    desk: str | None = Field(default=None, max_length=64)
    trader: str | None = Field(default=None, max_length=64)

    @field_validator("trade_reference", "instrument_name", "instrument_ticker")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if not cleaned:
            raise ValueError("Value must not be blank")
        return cleaned

    @field_validator("instrument_ticker")
    @classmethod
    def uppercase_ticker(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("instrument_isin")
    @classmethod
    def normalize_isin(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None

    @field_validator("currency")
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise ValueError("Currency must be a three-letter ISO code")
        return cleaned

    @field_validator("counterparty", "counterparty_code", "counterparty_country")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.split())
        return cleaned or None

    @model_validator(mode="after")
    def validate_dates(self) -> "TradeCreate":
        if self.settlement_date < self.trade_date:
            raise ValueError("settlement_date must be on or after trade_date")
        return self


class TradeRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    trade_reference: str
    instrument_name: str
    instrument_ticker: str
    instrument_isin: str | None = None
    asset_class: str | None = None
    counterparty: CounterpartyRead
    quantity: Decimal
    price: Decimal
    currency: str
    trade_date: date
    settlement_date: date
    transaction_type: TransactionType
    desk: str | None = None
    trader: str | None = None
    status: str
    created_by_id: UUID | None = None
    created_at: datetime
    updated_at: datetime


class MatchRequest(BaseModel):
    extracted_record_id: UUID
    internal_trade_id: UUID | None = None


class MatchResultRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    extracted_record_id: UUID
    internal_trade_id: UUID | None
    exception_id: UUID | None = None
    category: MatchCategory
    status: MatchStatus
    confidence: Decimal
    fields: list[dict[str, Any]]
    discrepancies: list[dict[str, Any]]
    missing_fields: list[dict[str, Any]]
    tolerances: dict[str, Any]
    selection_reason: str
    candidates_considered: list[dict[str, Any]]
    exposure_amount: Decimal | None = None
    exposure_currency: str | None = None
    exposure_usd: Decimal | None = None
    engine_version: str
    created_at: datetime
    updated_at: datetime
