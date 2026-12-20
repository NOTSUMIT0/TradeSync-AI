from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any


@dataclass
class ExtractionResult:
    normalized: dict[str, Any]
    field_confidences: dict[str, float]
    field_sources: dict[str, str]
    raw_fields: dict[str, str | None]
    issues: list[dict[str, str]]
    missing_fields: list[str]
    validation_errors: list[str]
    confidence: Decimal
    status: str


@dataclass
class ParsedDocument:
    text: str | None = None
    rows: list[list[Any]] | None = None
    row_sets: list[list[list[Any]]] = field(default_factory=list)
    pre_extracted: dict[str, str | None] | None = None
    pre_sources: dict[str, str] = field(default_factory=dict)
    hints: dict[str, str] = field(default_factory=dict)
    page_count: int | None = None
    ocr_applied: bool = False
    warnings: list[str] = field(default_factory=list)
    default_confidence: float = 95.0


@dataclass
class DocumentExtraction:
    format: str
    text: str | None
    page_count: int | None
    ocr_applied: bool
    records: list[ExtractionResult]
    warnings: list[str] = field(default_factory=list)
