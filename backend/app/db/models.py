from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(
        String(320), unique=True, nullable=False, index=True
    )
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="analyst")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    approval_status: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="approved",
        server_default="approved",
        index=True,
    )
    approved_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rejection_reason: Mapped[str | None] = mapped_column(Text)

    assigned_exceptions: Mapped[list["ExceptionRecord"]] = relationship(
        back_populates="assigned_to", foreign_keys="ExceptionRecord.assigned_to_id"
    )
    approved_exceptions: Mapped[list["ExceptionRecord"]] = relationship(
        back_populates="approved_by", foreign_keys="ExceptionRecord.approved_by_id"
    )
    resolved_exceptions: Mapped[list["ExceptionRecord"]] = relationship(
        back_populates="resolved_by", foreign_keys="ExceptionRecord.resolved_by_id"
    )


class Counterparty(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "counterparties"

    name: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True
    )
    code: Mapped[str | None] = mapped_column(String(64), unique=True)
    risk_classification: Mapped[str] = mapped_column(
        String(32), nullable=False, default="medium"
    )
    country: Mapped[str | None] = mapped_column(String(64))

    trades: Mapped[list["Trade"]] = relationship(back_populates="counterparty")


class Trade(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "trades"

    trade_reference: Mapped[str] = mapped_column(
        String(128), unique=True, nullable=False, index=True
    )
    instrument_name: Mapped[str] = mapped_column(String(255), nullable=False)
    instrument_ticker: Mapped[str] = mapped_column(String(64), nullable=False)
    instrument_isin: Mapped[str | None] = mapped_column(String(32))
    asset_class: Mapped[str | None] = mapped_column(String(32))

    counterparty_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("counterparties.id"),
        nullable=False,
        index=True,
    )
    counterparty: Mapped[Counterparty] = relationship(back_populates="trades")

    quantity: Mapped[Decimal] = mapped_column(Numeric(24, 6), nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(24, 8), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)

    trade_date: Mapped[date] = mapped_column(Date, nullable=False)
    settlement_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    transaction_type: Mapped[str] = mapped_column(String(8), nullable=False)

    desk: Mapped[str | None] = mapped_column(String(64))
    trader: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending", index=True
    )

    created_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    updated_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True
    )
    deleted_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    deletion_reason: Mapped[str | None] = mapped_column(Text)

    match_results: Mapped[list["MatchResult"]] = relationship(
        back_populates="internal_trade"
    )
    confirmation: Mapped["ConfirmationRecord | None"] = relationship(
        back_populates="trade", uselist=False
    )


class Document(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "documents"

    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(512), nullable=False)
    format: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    source_type: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="external",
        server_default="external",
        index=True,
    )
    content_type: Mapped[str | None] = mapped_column(String(128))
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="uploaded", index=True
    )
    category: Mapped[str | None] = mapped_column(String(64))
    uploaded_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), index=True
    )
    raw_text: Mapped[str | None] = mapped_column(Text)
    page_count: Mapped[int | None] = mapped_column(Integer)
    ocr_applied: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    extraction_confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    error_message: Mapped[str | None] = mapped_column(Text)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True
    )
    deleted_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    deletion_reason: Mapped[str | None] = mapped_column(Text)

    uploaded_by: Mapped[User | None] = relationship(foreign_keys=[uploaded_by_id])
    extracted_records: Mapped[list["ExtractedTradeRecord"]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        order_by="ExtractedTradeRecord.created_at",
    )


class ExtractedTradeRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "extracted_trade_records"

    document_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("documents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    document: Mapped[Document] = relationship(back_populates="extracted_records")

    trade_reference: Mapped[str | None] = mapped_column(String(128), index=True)
    instrument_name: Mapped[str | None] = mapped_column(String(255))
    instrument_ticker: Mapped[str | None] = mapped_column(String(64))
    instrument_isin: Mapped[str | None] = mapped_column(String(32))
    asset_class: Mapped[str | None] = mapped_column(String(32))
    counterparty_name: Mapped[str | None] = mapped_column(String(255))
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(24, 6))
    price: Mapped[Decimal | None] = mapped_column(Numeric(24, 8))
    currency: Mapped[str | None] = mapped_column(String(3))
    trade_date: Mapped[date | None] = mapped_column(Date)
    settlement_date: Mapped[date | None] = mapped_column(Date)
    transaction_type: Mapped[str | None] = mapped_column(String(8))

    confidence: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, default=Decimal("0")
    )
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="incomplete", index=True
    )
    field_confidences: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    field_sources: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    raw_fields: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    issues: Mapped[list[Any]] = mapped_column(JSON, default=list)
    missing_fields: Mapped[list[str]] = mapped_column(JSON, default=list)
    validation_errors: Mapped[list[str]] = mapped_column(JSON, default=list)

    match_result: Mapped["MatchResult | None"] = relationship(
        back_populates="extracted_record", uselist=False
    )


class MatchResult(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "match_results"

    extracted_record_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("extracted_trade_records.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    extracted_record: Mapped[ExtractedTradeRecord] = relationship(
        back_populates="match_result"
    )

    internal_trade_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("trades.id"), index=True
    )
    internal_trade: Mapped[Trade | None] = relationship(back_populates="match_results")

    category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    confidence: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    fields: Mapped[list[Any]] = mapped_column(JSON, default=list)
    discrepancies: Mapped[list[Any]] = mapped_column(JSON, default=list)
    missing_fields: Mapped[list[Any]] = mapped_column(JSON, default=list)
    tolerances: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    selection_reason: Mapped[str] = mapped_column(Text, nullable=False)
    candidates_considered: Mapped[list[Any]] = mapped_column(JSON, default=list)
    exposure_amount: Mapped[Decimal | None] = mapped_column(Numeric(24, 6))
    exposure_currency: Mapped[str | None] = mapped_column(String(3))
    exposure_usd: Mapped[Decimal | None] = mapped_column(Numeric(24, 2))
    engine_version: Mapped[str] = mapped_column(String(32), nullable=False)

    exception_record: Mapped["ExceptionRecord | None"] = relationship(
        back_populates="match_result", uselist=False
    )
    confirmation_record: Mapped["ConfirmationRecord | None"] = relationship(
        back_populates="match_result", uselist=False
    )

    @property
    def exception_id(self) -> UUID | None:
        return self.exception_record.id if self.exception_record else None


class ExceptionRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "exceptions"

    match_result_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("match_results.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    match_result: Mapped[MatchResult] = relationship(back_populates="exception_record")

    internal_trade_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("trades.id"), index=True
    )
    internal_trade: Mapped[Trade | None] = relationship()

    extracted_record_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("extracted_trade_records.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    extracted_record: Mapped[ExtractedTradeRecord] = relationship()

    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="open", index=True
    )
    risk_score: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    risk_level: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    priority: Mapped[str] = mapped_column(String(4), nullable=False, index=True)
    risk_reason: Mapped[str | None] = mapped_column(Text)
    exposure_usd: Mapped[Decimal] = mapped_column(
        Numeric(24, 2), nullable=False, default=Decimal("0")
    )

    assigned_to_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), index=True
    )
    assigned_to: Mapped[User | None] = relationship(
        back_populates="assigned_exceptions", foreign_keys=[assigned_to_id]
    )
    assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    approval_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending"
    )
    approved_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    approved_by: Mapped[User | None] = relationship(
        back_populates="approved_exceptions", foreign_keys=[approved_by_id]
    )
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approval_note: Mapped[str | None] = mapped_column(Text)

    resolution_note: Mapped[str | None] = mapped_column(Text)
    resolution_action: Mapped[str | None] = mapped_column(String(64))
    resolved_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    resolved_by: Mapped[User | None] = relationship(
        back_populates="resolved_exceptions", foreign_keys=[resolved_by_id]
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    explanation: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    explanation_generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )

    @property
    def assigned_to_name(self) -> str | None:
        return self.assigned_to.full_name if self.assigned_to else None

    @property
    def approved_by_name(self) -> str | None:
        return self.approved_by.full_name if self.approved_by else None

    @property
    def resolved_by_name(self) -> str | None:
        return self.resolved_by.full_name if self.resolved_by else None


class ConfirmationRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "confirmation_records"

    trade_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("trades.id"),
        nullable=False,
        unique=True,
        index=True,
    )
    trade: Mapped[Trade] = relationship(back_populates="confirmation")

    match_result_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("match_results.id"),
        unique=True,
        index=True,
    )
    match_result: Mapped[MatchResult | None] = relationship(
        back_populates="confirmation_record"
    )

    status: Mapped[str] = mapped_column(
        String(32), nullable=False, default="pending_approval", index=True
    )
    confirmation_reference: Mapped[str | None] = mapped_column(String(64), unique=True)
    content: Mapped[str | None] = mapped_column(Text)
    approved_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    approved_by: Mapped[User | None] = relationship(foreign_keys=[approved_by_id])
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    generated_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    generated_by: Mapped[User | None] = relationship(foreign_keys=[generated_by_id])
    generated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    history: Mapped[list[Any]] = mapped_column(JSON, default=list)


class AuditEvent(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "audit_events"

    timestamp: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )
    actor_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), index=True
    )
    actor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    actor_type: Mapped[str] = mapped_column(String(16), nullable=False, default="human")
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), index=True)
    trade_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("trades.id"), index=True
    )
    trade_reference: Mapped[str | None] = mapped_column(String(128), index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    previous_status: Mapped[str | None] = mapped_column(String(32))
    new_status: Mapped[str | None] = mapped_column(String(32))
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        "metadata", JSON, default=dict
    )


class DeletionRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "deletion_requests"

    entity_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    entity_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), nullable=False, index=True
    )
    entity_label: Mapped[str] = mapped_column(String(255), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="pending", index=True
    )
    requested_by_id: Mapped[UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    requested_by: Mapped[User] = relationship(foreign_keys=[requested_by_id])
    reviewed_by_id: Mapped[UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id")
    )
    reviewed_by: Mapped[User | None] = relationship(foreign_keys=[reviewed_by_id])
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)

    @property
    def requested_by_name(self) -> str | None:
        return self.requested_by.full_name if self.requested_by else None

    @property
    def reviewed_by_name(self) -> str | None:
        return self.reviewed_by.full_name if self.reviewed_by else None
