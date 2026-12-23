from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.errors import ConflictError, NotFoundError
from app.db.models import (
    ConfirmationRecord,
    ExceptionRecord,
    ExtractedTradeRecord,
    MatchResult,
    Trade,
    User,
)
from app.models.enums import ConfirmationStatus, MatchStatus
from app.services.audit import record_audit
from app.services.exception_service import create_exception_for_match_result
from app.services.matching_engine import (
    ToleranceConfig,
    match_extracted_against_candidates,
    snapshot_from_extracted,
    snapshot_from_trade,
)


def get_extracted_record_or_404(
    db: Session, extracted_record_id: UUID
) -> ExtractedTradeRecord:
    record = db.get(ExtractedTradeRecord, extracted_record_id)
    if record is None:
        raise NotFoundError(f"Extracted trade record {extracted_record_id} not found")
    return record


def _create_confirmation_if_missing(
    db: Session, trade: Trade, match_result: MatchResult
) -> ConfirmationRecord | None:
    existing = db.scalar(
        select(ConfirmationRecord).where(ConfirmationRecord.trade_id == trade.id)
    )
    if existing is not None:
        if existing.match_result_id is None:
            existing.match_result_id = match_result.id
            db.flush()
        return existing
    confirmation = ConfirmationRecord(
        trade_id=trade.id,
        match_result_id=match_result.id,
        status=ConfirmationStatus.PENDING_APPROVAL.value,
        history=[
            {
                "status": ConfirmationStatus.PENDING_APPROVAL.value,
                "at": match_result.created_at.isoformat()
                if match_result.created_at
                else "",
                "by": "system",
                "note": "Created after successful trade match",
            }
        ],
    )
    db.add(confirmation)
    db.flush()
    return confirmation


def run_matching_for_extracted_record(
    db: Session,
    record: ExtractedTradeRecord,
    *,
    actor: User,
    forced_internal_trade_id: UUID | None = None,
) -> tuple[MatchResult, ExceptionRecord | None]:
    """Run deterministic matching for one extracted record, idempotently."""
    existing = db.scalar(
        select(MatchResult).where(MatchResult.extracted_record_id == record.id)
    )
    if existing is not None:
        if forced_internal_trade_id is not None:
            if existing.internal_trade_id is None:
                raise ConflictError(
                    "This extracted record already has an unmatched result; "
                    "create a new extracted record to force a manual association"
                )
            if existing.internal_trade_id != forced_internal_trade_id:
                raise ConflictError(
                    "Extracted record is already associated with another internal "
                    "trade; duplicate trade associations are prevented"
                )
        return existing, existing.exception_record

    settings = get_settings()
    trades: list[Trade]
    if forced_internal_trade_id is not None:
        trade = db.scalar(
            select(Trade)
            .options(joinedload(Trade.counterparty))
            .where(
                Trade.id == forced_internal_trade_id,
                Trade.deleted_at.is_(None),
            )
        )
        if trade is None:
            raise NotFoundError(f"Internal trade {forced_internal_trade_id} not found")
        other_association = db.scalar(
            select(MatchResult).where(
                MatchResult.internal_trade_id == forced_internal_trade_id,
                MatchResult.extracted_record_id != record.id,
            )
        )
        if other_association is not None:
            raise ConflictError(
                "Internal trade is already associated with another extracted "
                "record; duplicate trade associations are prevented"
            )
        trades = [trade]
        previous_trade_status = trade.status
    else:
        associated_ids = set(
            db.scalars(
                select(MatchResult.internal_trade_id).where(
                    MatchResult.extracted_record_id != record.id,
                    MatchResult.internal_trade_id.is_not(None),
                )
            ).all()
        )
        all_trades = list(
            db.scalars(
                select(Trade)
                .options(joinedload(Trade.counterparty))
                .where(Trade.deleted_at.is_(None))
                .order_by(Trade.created_at, Trade.id)
            ).all()
        )
        trades = [trade for trade in all_trades if trade.id not in associated_ids]
        previous_trade_status = None

    candidate_snapshots = [snapshot_from_trade(trade) for trade in trades]
    extracted_snapshot = snapshot_from_extracted(record)
    outcome = match_extracted_against_candidates(
        extracted_snapshot,
        candidate_snapshots,
        config=ToleranceConfig.from_settings(),
        fx_rates=settings.fx_rates,
        forced_internal_trade_id=forced_internal_trade_id,
    )

    selected_trade: Trade | None = None
    if outcome.selected_trade_id is not None:
        selected_trade = next(
            (trade for trade in trades if trade.id == outcome.selected_trade_id),
            None,
        )

    match_result = MatchResult(
        extracted_record_id=record.id,
        internal_trade_id=outcome.selected_trade_id,
        category=outcome.category,
        status=outcome.status,
        confidence=outcome.confidence,
        fields=outcome.fields,
        discrepancies=outcome.discrepancies,
        missing_fields=outcome.missing_fields,
        tolerances=outcome.tolerances,
        selection_reason=outcome.selection_reason,
        candidates_considered=outcome.candidates_considered,
        exposure_amount=outcome.exposure_amount,
        exposure_currency=outcome.exposure_currency,
        exposure_usd=outcome.exposure_usd,
        engine_version=settings.matching_engine_version,
        internal_trade=selected_trade,
        extracted_record=record,
    )
    db.add(match_result)
    db.flush()

    exception: ExceptionRecord | None = None
    if selected_trade is not None:
        if outcome.status == MatchStatus.MATCHED.value:
            selected_trade.status = "matched"
            _create_confirmation_if_missing(db, selected_trade, match_result)
        else:
            selected_trade.status = "exception"

    event_type = (
        "Manual match linked"
        if forced_internal_trade_id is not None
        else "Matching completed"
    )
    document_id = record.document_id
    record_audit(
        db,
        event_type=event_type,
        entity_type="match_result",
        entity_id=match_result.id,
        description=(
            f"Matching completed for extracted record {record.id} "
            f"(document {document_id}): {outcome.category}, confidence "
            f"{outcome.confidence}. {outcome.selection_reason}"
        ),
        actor=actor,
        trade_id=selected_trade.id if selected_trade else None,
        trade_reference=selected_trade.trade_reference if selected_trade else None,
        previous_status=previous_trade_status,
        new_status=outcome.status,
        metadata={
            "extracted_record_id": str(record.id),
            "document_id": str(document_id),
            "category": outcome.category,
            "confidence": str(outcome.confidence),
            "selection_reason": outcome.selection_reason,
            "candidates_considered": outcome.candidates_considered,
            "exposure_usd": str(outcome.exposure_usd)
            if outcome.exposure_usd is not None
            else None,
            "engine_version": settings.matching_engine_version,
        },
    )

    if outcome.status == MatchStatus.EXCEPTION.value:
        exception = create_exception_for_match_result(db, match_result)
    return match_result, exception
