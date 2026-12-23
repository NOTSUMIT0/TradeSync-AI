from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.errors import ConflictError, NotFoundError
from app.db.models import DeletionRequest, Document, Trade, User
from app.models.enums import DeletionEntityType, DeletionRequestStatus
from app.schemas.deletions import DeletionRequestCreate, DeletionReviewRequest
from app.services.audit import record_audit


def _get_active_document(db: Session, document_id: UUID) -> Document:
    document = db.scalar(
        select(Document).where(
            Document.id == document_id, Document.deleted_at.is_(None)
        )
    )
    if document is None:
        raise NotFoundError(f"Document {document_id} not found")
    return document


def _get_active_trade(db: Session, trade_id: UUID) -> Trade:
    trade = db.scalar(
        select(Trade).where(Trade.id == trade_id, Trade.deleted_at.is_(None))
    )
    if trade is None:
        raise NotFoundError(f"Trade {trade_id} not found")
    return trade


def _create_request(
    db: Session,
    *,
    entity_type: DeletionEntityType,
    entity_id: UUID,
    entity_label: str,
    payload: DeletionRequestCreate,
    actor: User,
) -> DeletionRequest:
    pending = db.scalar(
        select(DeletionRequest).where(
            DeletionRequest.entity_type == entity_type.value,
            DeletionRequest.entity_id == entity_id,
            DeletionRequest.status == DeletionRequestStatus.PENDING.value,
        )
    )
    if pending is not None:
        raise ConflictError("A deletion request for this item is already pending")
    request = DeletionRequest(
        entity_type=entity_type.value,
        entity_id=entity_id,
        entity_label=entity_label,
        reason=payload.reason.strip() if payload.reason else None,
        status=DeletionRequestStatus.PENDING.value,
        requested_by_id=actor.id,
        requested_by=actor,
    )
    db.add(request)
    db.flush()
    record_audit(
        db,
        event_type="Deletion requested",
        entity_type=entity_type.value,
        entity_id=entity_id,
        description=(
            f"Deletion of {entity_type.value} '{entity_label}' requested by "
            f"{actor.full_name}. Reason: {request.reason or 'not provided'}."
        ),
        actor=actor,
        trade_id=entity_id if entity_type == DeletionEntityType.TRADE else None,
        trade_reference=(
            entity_label if entity_type == DeletionEntityType.TRADE else None
        ),
        new_status=DeletionRequestStatus.PENDING.value,
        metadata={
            "deletion_request_id": str(request.id),
            "entity_type": entity_type.value,
            "entity_id": str(entity_id),
            "reason": request.reason,
        },
    )
    return request


def request_document_deletion(
    db: Session, document_id: UUID, payload: DeletionRequestCreate, actor: User
) -> DeletionRequest:
    document = _get_active_document(db, document_id)
    return _create_request(
        db,
        entity_type=DeletionEntityType.DOCUMENT,
        entity_id=document.id,
        entity_label=document.file_name,
        payload=payload,
        actor=actor,
    )


def request_trade_deletion(
    db: Session, trade_id: UUID, payload: DeletionRequestCreate, actor: User
) -> DeletionRequest:
    trade = _get_active_trade(db, trade_id)
    return _create_request(
        db,
        entity_type=DeletionEntityType.TRADE,
        entity_id=trade.id,
        entity_label=trade.trade_reference,
        payload=payload,
        actor=actor,
    )


def _request_query():
    return select(DeletionRequest).options(
        joinedload(DeletionRequest.requested_by),
        joinedload(DeletionRequest.reviewed_by),
    )


def get_deletion_request_or_404(db: Session, request_id: UUID) -> DeletionRequest:
    request = db.scalar(_request_query().where(DeletionRequest.id == request_id))
    if request is None:
        raise NotFoundError(f"Deletion request {request_id} not found")
    return request


def list_deletion_requests(
    db: Session,
    *,
    status: str | None = None,
    entity_type: str | None = None,
) -> list[DeletionRequest]:
    query = _request_query().order_by(DeletionRequest.created_at.desc())
    if status:
        query = query.where(DeletionRequest.status == status)
    if entity_type:
        query = query.where(DeletionRequest.entity_type == entity_type)
    return list(db.scalars(query).all())


def _review_request(
    db: Session,
    request: DeletionRequest,
    actor: User,
    payload: DeletionReviewRequest | None,
    *,
    approve: bool,
) -> DeletionRequest:
    if request.status != DeletionRequestStatus.PENDING.value:
        raise ConflictError("Deletion request has already been reviewed")
    if not approve:
        request.status = DeletionRequestStatus.REJECTED.value
        request.reviewed_by_id = actor.id
        request.reviewed_by = actor
        request.reviewed_at = datetime.now(UTC)
        request.review_note = payload.note.strip() if payload and payload.note else None
        db.flush()
        record_audit(
            db,
            event_type="Deletion rejected",
            entity_type=request.entity_type,
            entity_id=request.entity_id,
            description=(
                f"Deletion request {request.id} for {request.entity_type} "
                f"'{request.entity_label}' rejected by {actor.full_name}."
            ),
            actor=actor,
            trade_id=(
                request.entity_id
                if request.entity_type == DeletionEntityType.TRADE.value
                else None
            ),
            trade_reference=(
                request.entity_label
                if request.entity_type == DeletionEntityType.TRADE.value
                else None
            ),
            previous_status=DeletionRequestStatus.PENDING.value,
            new_status=DeletionRequestStatus.REJECTED.value,
            metadata={
                "deletion_request_id": str(request.id),
                "review_note": request.review_note,
            },
        )
        return request

    now = datetime.now(UTC)
    note = payload.note.strip() if payload and payload.note else None
    reason = request.reason or note
    if request.entity_type == DeletionEntityType.DOCUMENT.value:
        entity: Document | Trade | None = db.get(Document, request.entity_id)
        if entity is None or entity.deleted_at is not None:
            raise ConflictError("Document is no longer available for deletion")
    else:
        entity = db.get(Trade, request.entity_id)
        if entity is None or entity.deleted_at is not None:
            raise ConflictError("Trade is no longer available for deletion")
    entity.deleted_at = now
    entity.deleted_by_id = actor.id
    entity.deletion_reason = reason or f"Approved deletion request {request.id}"

    request.status = DeletionRequestStatus.APPROVED.value
    request.reviewed_by_id = actor.id
    request.reviewed_by = actor
    request.reviewed_at = now
    request.review_note = note
    db.flush()
    record_audit(
        db,
        event_type=(
            "Document deleted"
            if request.entity_type == DeletionEntityType.DOCUMENT.value
            else "Trade deleted"
        ),
        entity_type=request.entity_type,
        entity_id=request.entity_id,
        description=(
            f"{request.entity_type.title()} '{request.entity_label}' archived/"
            f"soft-deleted after admin approval by {actor.full_name}. "
            f"Reason: {entity.deletion_reason}."
        ),
        actor=actor,
        trade_id=(entity.id if isinstance(entity, Trade) else None),
        trade_reference=(entity.trade_reference if isinstance(entity, Trade) else None),
        previous_status=DeletionRequestStatus.PENDING.value,
        new_status=DeletionRequestStatus.APPROVED.value,
        metadata={
            "deletion_request_id": str(request.id),
            "entity_id": str(request.entity_id),
            "reason": entity.deletion_reason,
            "review_note": note,
            "soft_deleted": True,
        },
    )
    return request


def approve_deletion_request(
    db: Session,
    request: DeletionRequest,
    actor: User,
    payload: DeletionReviewRequest | None,
) -> DeletionRequest:
    return _review_request(db, request, actor, payload, approve=True)


def reject_deletion_request(
    db: Session,
    request: DeletionRequest,
    actor: User,
    payload: DeletionReviewRequest | None,
) -> DeletionRequest:
    return _review_request(db, request, actor, payload, approve=False)
