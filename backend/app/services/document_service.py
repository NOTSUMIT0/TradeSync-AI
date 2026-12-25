from __future__ import annotations

import hashlib
import re
import uuid
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import (
    ConflictError,
    ExtractionError,
    NotFoundError,
    PayloadTooLargeError,
    UnsupportedDocumentError,
    ValidationError,
)
from app.db.models import (
    ConfirmationRecord,
    Document,
    ExceptionRecord,
    ExtractedTradeRecord,
    MatchResult,
    Trade,
    User,
)
from app.models.enums import DocumentFormat, DocumentStatus
from app.services.audit import record_audit
from app.services.extraction.parsers import parse_document_content
from app.services.extraction.pipeline import run_extraction_pipeline
from app.services.matching_service import run_matching_for_extracted_record

EXTENSION_FORMAT_MAP: dict[str, DocumentFormat] = {
    ".pdf": DocumentFormat.PDF,
    ".xlsx": DocumentFormat.XLSX,
    ".csv": DocumentFormat.CSV,
    ".eml": DocumentFormat.EML,
    ".swift": DocumentFormat.SWIFT,
    ".fin": DocumentFormat.SWIFT,
    ".mt": DocumentFormat.SWIFT,
    ".msg": DocumentFormat.MSG,
    ".txt": DocumentFormat.TXT,
    ".png": DocumentFormat.IMAGE,
    ".jpg": DocumentFormat.IMAGE,
    ".jpeg": DocumentFormat.IMAGE,
    ".tif": DocumentFormat.IMAGE,
    ".tiff": DocumentFormat.IMAGE,
}


def _sanitize_filename(file_name: str) -> str:
    base = Path(file_name or "upload").name
    base = re.sub(r"[\x00-\x1f\x7f]", "", base).strip()
    base = base.replace("\\", "_").replace("/", "_")
    if not base:
        base = "upload"
    return base[:255]


def _validate_magic(content: bytes, document_format: DocumentFormat) -> None:
    if document_format == DocumentFormat.PDF:
        if not content.startswith(b"%PDF-"):
            raise UnsupportedDocumentError("File content is not a valid PDF")
    elif document_format == DocumentFormat.XLSX:
        if not content.startswith(b"PK\x03\x04"):
            raise UnsupportedDocumentError("File content is not a valid XLSX archive")
    elif document_format == DocumentFormat.MSG:
        if not content.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            raise UnsupportedDocumentError("File content is not a valid MSG file")
    elif document_format == DocumentFormat.IMAGE:
        signatures = (
            b"\x89PNG\r\n\x1a\n",
            b"\xff\xd8\xff",
            b"II*\x00",
            b"MM\x00*",
        )
        if not any(content.startswith(sig) for sig in signatures):
            raise UnsupportedDocumentError(
                "File content is not a supported PNG/JPEG/TIFF image"
            )
    else:
        if b"\x00" in content[:4096]:
            raise UnsupportedDocumentError(
                f"Binary content is not valid for {document_format.value} format"
            )


def detect_document_format(
    file_name: str, content_type: str | None = None
) -> DocumentFormat:
    extension = Path(file_name).suffix.lower()
    if extension:
        if extension in EXTENSION_FORMAT_MAP:
            return EXTENSION_FORMAT_MAP[extension]
        raise UnsupportedDocumentError(
            f"Unsupported file type '{extension}'. Allowed formats: PDF, XLSX, "
            "CSV, EML, SWIFT, MSG, TXT, PNG, JPG, TIFF"
        )
    if content_type:
        mapping = {
            "application/pdf": DocumentFormat.PDF,
            "text/csv": DocumentFormat.CSV,
            "message/rfc822": DocumentFormat.EML,
            "text/plain": DocumentFormat.TXT,
            "image/png": DocumentFormat.IMAGE,
            "image/jpeg": DocumentFormat.IMAGE,
            "image/tiff": DocumentFormat.IMAGE,
        }
        if content_type in mapping:
            return mapping[content_type]
    raise UnsupportedDocumentError(
        f"Unsupported file type '{content_type or 'unknown'}'. Allowed formats: "
        "PDF, XLSX, CSV, EML, SWIFT, MSG, TXT, PNG, JPG, TIFF"
    )


def _storage_root() -> Path:
    root = get_settings().document_storage_dir.resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _resolve_stored_path(stored_path: str) -> Path:
    root = _storage_root()
    candidate = Path(stored_path)
    if not candidate.is_absolute():
        candidate = root / candidate
    resolved = candidate.resolve()
    if not resolved.is_relative_to(root):
        raise ValidationError("Stored document path escapes storage directory")
    return resolved


def upload_document(
    db: Session,
    *,
    file_name: str,
    content_type: str | None,
    content: bytes,
    actor: User,
) -> Document:
    settings = get_settings()
    sanitized_name = _sanitize_filename(file_name)
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if not content:
        raise ValidationError("Uploaded file is empty")
    if len(content) > max_bytes:
        raise PayloadTooLargeError(
            f"File exceeds maximum upload size of {settings.max_upload_size_mb} MB"
        )
    document_format = detect_document_format(sanitized_name, content_type)
    _validate_magic(content, document_format)

    storage_root = _storage_root()
    extension = (
        Path(sanitized_name).suffix.lower() or f".{document_format.value.lower()}"
    )
    stored_name = f"{uuid.uuid4().hex}{extension}"
    destination = (storage_root / stored_name).resolve()
    if not destination.is_relative_to(storage_root):
        raise ValidationError("Invalid destination path")
    destination.write_bytes(content)

    checksum = hashlib.sha256(content).hexdigest()
    document = Document(
        file_name=sanitized_name,
        storage_path=str(destination),
        format=document_format.value,
        content_type=content_type,
        size_bytes=len(content),
        sha256=checksum,
        status=DocumentStatus.UPLOADED.value,
        uploaded_by_id=actor.id,
    )
    db.add(document)
    db.flush()

    record_audit(
        db,
        event_type="Document uploaded",
        entity_type="document",
        entity_id=document.id,
        description=(
            f"Document '{sanitized_name}' uploaded ({document_format.value}, "
            f"{len(content)} bytes)."
        ),
        actor=actor,
        metadata={
            "file_name": sanitized_name,
            "format": document_format.value,
            "size_bytes": len(content),
            "sha256": checksum,
        },
    )
    return document


def _existing_process_results(
    db: Session, document: Document
) -> tuple[list[ExtractedTradeRecord], list[Any], list[Any]]:
    records = list(
        db.scalars(
            select(ExtractedTradeRecord)
            .where(ExtractedTradeRecord.document_id == document.id)
            .order_by(ExtractedTradeRecord.created_at, ExtractedTradeRecord.id)
        ).all()
    )
    match_results = [record.match_result for record in records if record.match_result]
    exceptions = [
        match.exception_record for match in match_results if match.exception_record
    ]
    return records, match_results, exceptions


def process_document(
    db: Session,
    document: Document,
    *,
    actor: User,
    forced_internal_trade_id: Any | None = None,
    run_matching: bool = True,
) -> tuple[Document, list[ExtractedTradeRecord], list[Any], list[Any]]:
    if document.status == DocumentStatus.PROCESSED.value:
        records, match_results, exceptions = _existing_process_results(db, document)
        return document, records, match_results, exceptions
    if document.status == DocumentStatus.PROCESSING.value:
        raise ConflictError("Document is currently being processed")

    previous_status = document.status
    document.status = DocumentStatus.PROCESSING.value
    document.error_message = None
    db.flush()

    try:
        path = _resolve_stored_path(document.storage_path)
        if not path.exists():
            raise ExtractionError("Stored document file is missing")
        content = path.read_bytes()
        document_format = DocumentFormat(document.format)
        parsed = parse_document_content(
            content,
            file_name=document.file_name,
            document_format=document_format,
            file_path=path,
        )
        extraction = run_extraction_pipeline(parsed, document_format=document_format)
    except ExtractionError as exc:
        document.status = DocumentStatus.FAILED.value
        document.error_message = exc.message
        document.processed_at = datetime.now(UTC)
        record_audit(
            db,
            event_type="Extraction failed",
            entity_type="document",
            entity_id=document.id,
            description=(
                f"Extraction failed for document '{document.file_name}': {exc.message}"
            ),
            actor=actor,
            previous_status=previous_status,
            new_status=DocumentStatus.FAILED.value,
            metadata={"error": exc.message},
        )
        db.commit()
        raise
    except Exception as exc:
        document.status = DocumentStatus.FAILED.value
        document.error_message = f"Unexpected extraction error: {exc}"
        document.processed_at = datetime.now(UTC)
        record_audit(
            db,
            event_type="Extraction failed",
            entity_type="document",
            entity_id=document.id,
            description=(
                f"Extraction failed for document '{document.file_name}': "
                f"unexpected error"
            ),
            actor=actor,
            previous_status=previous_status,
            new_status=DocumentStatus.FAILED.value,
            metadata={"error": str(exc)},
        )
        db.commit()
        raise ExtractionError(f"Document extraction failed: {exc}") from exc

    document.raw_text = extraction.text
    document.page_count = extraction.page_count
    document.ocr_applied = extraction.ocr_applied
    document.error_message = None

    records: list[ExtractedTradeRecord] = []
    match_results: list[Any] = []
    exceptions: list[Any] = []
    confidences: list[Decimal] = []

    for result in extraction.records:
        normalized = result.normalized
        record = ExtractedTradeRecord(
            document_id=document.id,
            trade_reference=normalized.get("trade_reference"),
            instrument_name=normalized.get("instrument_name"),
            instrument_ticker=normalized.get("instrument_ticker"),
            instrument_isin=normalized.get("instrument_isin"),
            counterparty_name=normalized.get("counterparty_name"),
            quantity=normalized.get("quantity"),
            price=normalized.get("price"),
            currency=normalized.get("currency"),
            trade_date=normalized.get("trade_date"),
            settlement_date=normalized.get("settlement_date"),
            transaction_type=normalized.get("transaction_type"),
            confidence=result.confidence,
            status=result.status,
            field_confidences=result.field_confidences,
            field_sources=result.field_sources,
            raw_fields=result.raw_fields,
            issues=result.issues,
            missing_fields=result.missing_fields,
            validation_errors=result.validation_errors,
        )
        document.extracted_records.append(record)
        db.add(record)
        db.flush()
        records.append(record)
        confidences.append(result.confidence)

        record_audit(
            db,
            event_type="Extraction completed",
            entity_type="extracted_record",
            entity_id=record.id,
            description=(
                f"Extraction completed for document '{document.file_name}': "
                f"status {result.status}, confidence {result.confidence}, "
                f"missing fields {result.missing_fields}."
            ),
            actor=actor,
            metadata={
                "document_id": str(document.id),
                "extracted_record_id": str(record.id),
                "status": result.status,
                "confidence": str(result.confidence),
                "missing_fields": result.missing_fields,
                "validation_errors": result.validation_errors,
                "issues": result.issues,
            },
        )

    if run_matching:
        for record in records:
            match_result, exception = run_matching_for_extracted_record(
                db,
                record,
                actor=actor,
                forced_internal_trade_id=forced_internal_trade_id,
            )
            match_results.append(match_result)
            if exception is not None:
                exceptions.append(exception)

    if confidences:
        average = (sum(confidences, Decimal("0")) / Decimal(len(confidences))).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        document.extraction_confidence = average
    document.status = DocumentStatus.PROCESSED.value
    document.processed_at = datetime.now(UTC)
    db.flush()
    return document, records, match_results, exceptions


def get_document_or_404(db: Session, document_id: Any) -> Document:
    document = db.get(Document, document_id)
    if document is None:
        raise NotFoundError(f"Document {document_id} not found")
    return document


def delete_document(db: Session, document: Document, *, actor: User) -> None:
    """Delete an ingested document, linked match artifacts, and stored file."""
    records = list(
        db.scalars(
            select(ExtractedTradeRecord).where(
                ExtractedTradeRecord.document_id == document.id
            )
        ).all()
    )
    record_ids = [record.id for record in records]

    match_results: list[MatchResult] = []
    if record_ids:
        match_results = list(
            db.scalars(
                select(MatchResult).where(
                    MatchResult.extracted_record_id.in_(record_ids)
                )
            ).all()
        )
    match_ids = [match.id for match in match_results]
    affected_trade_ids = {
        match.internal_trade_id
        for match in match_results
        if match.internal_trade_id is not None
    }

    confirmations_deleted = 0
    if match_ids:
        confirmations = list(
            db.scalars(
                select(ConfirmationRecord).where(
                    ConfirmationRecord.match_result_id.in_(match_ids)
                )
            ).all()
        )
        confirmations_deleted = len(confirmations)
        for confirmation in confirmations:
            db.delete(confirmation)
        db.flush()

    exceptions_deleted = 0
    if match_ids or record_ids:
        if match_ids and record_ids:
            exception_query = select(ExceptionRecord).where(
                ExceptionRecord.match_result_id.in_(match_ids)
                | ExceptionRecord.extracted_record_id.in_(record_ids)
            )
        elif match_ids:
            exception_query = select(ExceptionRecord).where(
                ExceptionRecord.match_result_id.in_(match_ids)
            )
        else:
            exception_query = select(ExceptionRecord).where(
                ExceptionRecord.extracted_record_id.in_(record_ids)
            )
        exceptions = list(db.scalars(exception_query).all())
        exceptions_deleted = len(exceptions)
        for exception in exceptions:
            db.delete(exception)
        db.flush()

    for match_result in match_results:
        db.delete(match_result)
    db.flush()

    for trade_id in affected_trade_ids:
        trade = db.get(Trade, trade_id)
        if trade is None:
            continue
        remaining_match = db.scalar(
            select(MatchResult.id).where(MatchResult.internal_trade_id == trade.id)
        )
        remaining_confirmation = db.scalar(
            select(ConfirmationRecord.id).where(ConfirmationRecord.trade_id == trade.id)
        )
        if remaining_match is None and remaining_confirmation is None:
            trade.status = "pending"

    document_uuid = str(document.id)
    file_name = document.file_name
    previous_status = document.status
    storage_path = document.storage_path
    metadata = {
        "deleted_document_id": document_uuid,
        "file_name": file_name,
        "format": document.format,
        "previous_status": previous_status,
        "extracted_records_deleted": len(records),
        "match_results_deleted": len(match_results),
        "exceptions_deleted": exceptions_deleted,
        "confirmations_deleted": confirmations_deleted,
    }

    db.delete(document)
    db.flush()
    record_audit(
        db,
        event_type="Document deleted",
        entity_type="document",
        entity_id=document_uuid,
        description=(
            f"Document '{file_name}' ({document_uuid}) deleted by {actor.full_name}."
        ),
        actor=actor,
        previous_status=previous_status,
        new_status="deleted",
        metadata=metadata,
    )
    db.commit()

    try:
        stored = _resolve_stored_path(storage_path)
        stored.unlink(missing_ok=True)
    except (ValidationError, OSError):
        pass
