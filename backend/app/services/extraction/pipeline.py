"""Top-level extraction pipeline orchestration."""

from __future__ import annotations

from app.core.errors import ExtractionError
from app.models.enums import DocumentFormat
from app.services.extraction.parsers import extract_from_parsed
from app.services.extraction.types import DocumentExtraction, ParsedDocument


def run_extraction_pipeline(
    parsed: ParsedDocument, *, document_format: DocumentFormat
) -> DocumentExtraction:
    records = extract_from_parsed(parsed)
    if not records:
        raise ExtractionError("No trade records could be extracted from document")
    if all(
        not any(value for value in record.raw_fields.values()) for record in records
    ):
        raise ExtractionError(
            "No relevant trade information could be identified in the document"
        )
    return DocumentExtraction(
        format=document_format.value,
        text=parsed.text,
        page_count=parsed.page_count,
        ocr_applied=parsed.ocr_applied,
        records=records,
        warnings=parsed.warnings,
    )
