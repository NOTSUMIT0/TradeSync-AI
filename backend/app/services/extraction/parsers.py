"""File-format parsers. All parsers treat their input as untrusted data."""

from __future__ import annotations

import csv
import html
import io
import re
import tempfile
from datetime import date, datetime
from decimal import Decimal
from email import policy
from email.parser import BytesParser
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.errors import ExtractionError
from app.models.enums import DocumentFormat
from app.services.extraction.parsing import (
    ISIN_PATTERN,
    REFERENCE_PATTERN,
    clean_raw_value,
    normalize_extraction,
)
from app.services.extraction.text_extractor import extract_fields_from_text
from app.services.extraction.types import ExtractionResult, ParsedDocument


def normalize_newlines(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _resolve_ocr_language() -> tuple[str, str | None]:
    import pytesseract

    settings = get_settings()
    requested = settings.extraction_ocr_language
    try:
        available = pytesseract.get_languages(config="")
    except Exception as exc:
        raise ExtractionError(
            f"Tesseract OCR language discovery failed: {exc}"
        ) from exc
    if requested in available:
        return requested, None
    if "eng" in available:
        warning = f"Configured OCR language '{requested}' unavailable; using 'eng'"
        return "eng", warning
    fallbacks = [lang for lang in available if lang not in {"osd", "equ"}]
    if fallbacks:
        warning = (
            f"Configured OCR language '{requested}' unavailable; using '{fallbacks[0]}'"
        )
        return fallbacks[0], warning
    raise ExtractionError(
        f"No usable Tesseract language data available for '{requested}'"
    )


def _run_ocr_image(image: Any) -> str:
    import pytesseract

    settings = get_settings()
    if not settings.extraction_ocr_enabled:
        raise ExtractionError("OCR is disabled by configuration")
    language, warning = _resolve_ocr_language()
    try:
        text = pytesseract.image_to_string(image, lang=language)
    except Exception as exc:
        raise ExtractionError(f"OCR failed: {exc}") from exc
    return normalize_newlines(text).strip() if text else ""


def parse_pdf(content: bytes) -> ParsedDocument:
    from pypdf import PdfReader

    settings = get_settings()
    warnings: list[str] = []
    try:
        reader = PdfReader(io.BytesIO(content))
    except Exception as exc:
        raise ExtractionError(f"Invalid or unreadable PDF: {exc}") from exc

    if reader.is_encrypted:
        try:
            decrypted = reader.decrypt("")
            if not decrypted:
                raise ExtractionError("Encrypted PDF cannot be processed")
        except ExtractionError:
            raise
        except Exception as exc:
            raise ExtractionError(f"Encrypted PDF cannot be processed: {exc}") from exc

    pages: list[str] = []
    for index, page in enumerate(reader.pages):
        try:
            pages.append(page.extract_text() or "")
        except Exception as exc:
            warnings.append(f"PDF page {index + 1} text extraction failed: {exc}")
            pages.append("")
    text = normalize_newlines("\n\n".join(pages)).strip()
    page_count = len(reader.pages)
    threshold = max(
        settings.extraction_min_pdf_text_chars,
        page_count * max(10, settings.extraction_min_pdf_text_chars // 2),
    )
    ocr_applied = False
    default_confidence = 95.0

    if len(text) < threshold:
        if settings.extraction_ocr_enabled:
            try:
                from pdf2image import convert_from_bytes

                images = convert_from_bytes(content, dpi=200)
                ocr_pages = [_run_ocr_image(image) for image in images]
                ocr_text = "\n\n".join(part for part in ocr_pages if part).strip()
                if ocr_text:
                    text = ocr_text
                    ocr_applied = True
                    default_confidence = 85.0
                else:
                    warnings.append("OCR produced no text from scanned PDF")
            except ExtractionError as exc:
                if not text:
                    raise
                warnings.append(f"OCR fallback failed: {exc.message}")
            except Exception as exc:
                if not text:
                    raise ExtractionError(f"OCR fallback failed: {exc}") from exc
                warnings.append(f"OCR fallback failed: {exc}")
        elif not text:
            raise ExtractionError(
                "PDF contains no extractable text and OCR is disabled"
            )

    if not text:
        raise ExtractionError("No extractable text found in PDF")

    return ParsedDocument(
        text=text,
        page_count=page_count,
        ocr_applied=ocr_applied,
        warnings=warnings,
        default_confidence=default_confidence,
    )


def parse_image(content: bytes) -> ParsedDocument:
    from PIL import Image

    try:
        image = Image.open(io.BytesIO(content))
        image.load()
    except Exception as exc:
        raise ExtractionError(f"Invalid or unreadable image: {exc}") from exc

    text = _run_ocr_image(image)
    if not text:
        raise ExtractionError("OCR produced no text from image")
    warnings = []
    _, warning = _resolve_ocr_language()
    if warning:
        warnings.append(warning)
    return ParsedDocument(
        text=text,
        page_count=1,
        ocr_applied=True,
        warnings=warnings,
        default_confidence=85.0,
    )


def decode_text_bytes(content: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    return content.decode("utf-8", errors="replace")


def parse_text_content(content: bytes) -> ParsedDocument:
    return ParsedDocument(text=normalize_newlines(decode_text_bytes(content)))


def _strip_html(raw: str) -> str:
    without_scripts = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", raw)
    spaced = re.sub(r"(?i)<(br|/p|/div|/tr|/li)[^>]*>", "\n", without_scripts)
    text = re.sub(r"<[^>]+>", " ", spaced)
    return html.unescape(text)


def _display_name(value: str) -> str:
    match = re.match(r'^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$', value or "")
    if match:
        return match.group(1).strip()
    return ""


def _email_text(
    subject: str,
    sender: str,
    recipients: str,
    date_header: str,
    body: str,
) -> str:
    header_lines = [
        f"Subject: {subject}" if subject else "",
        f"From: {sender}" if sender else "",
        f"To: {recipients}" if recipients else "",
        f"Date: {date_header}" if date_header else "",
    ]
    header_text = "\n".join(line for line in header_lines if line)
    return normalize_newlines(f"{header_text}\n\n{body}".strip())


def _reference_from_subject(subject: str) -> str | None:
    match = REFERENCE_PATTERN.search(subject or "")
    return match.group(1).upper() if match else None


def parse_email(content: bytes) -> ParsedDocument:
    try:
        message = BytesParser(policy=policy.default).parsebytes(content)
    except Exception as exc:
        raise ExtractionError(f"Invalid email message: {exc}") from exc
    warnings: list[str] = []
    subject = str(message.get("Subject", "") or "")
    sender = str(message.get("From", "") or "")
    recipients = str(message.get("To", "") or "")
    date_header = str(message.get("Date", "") or "")

    plain_parts: list[str] = []
    html_parts: list[str] = []
    for part in message.walk():
        if part.is_multipart():
            continue
        content_type = part.get_content_type()
        disposition = part.get_content_disposition()
        if disposition == "attachment":
            continue
        if content_type not in {"text/plain", "text/html"}:
            continue
        try:
            payload = part.get_payload(decode=True)
            if payload is None:
                payload = str(part.get_payload()).encode("utf-8", errors="replace")
            charset = part.get_content_charset() or "utf-8"
            decoded = payload.decode(charset, errors="replace")
        except Exception as exc:
            warnings.append(f"Email {content_type} part decode failed: {exc}")
            continue
        if content_type == "text/plain":
            plain_parts.append(decoded)
        else:
            html_parts.append(_strip_html(decoded))

    body = "\n\n".join(part.strip() for part in plain_parts if part.strip())
    if not body:
        body = "\n\n".join(part.strip() for part in html_parts if part.strip())
    text = _email_text(subject, sender, recipients, date_header, body)

    hints: dict[str, str] = {}
    sender_name = _display_name(sender)
    if sender_name:
        hints["counterparty"] = sender_name
    subject_ref = _reference_from_subject(subject)
    if subject_ref:
        hints["trade_reference"] = subject_ref
    return ParsedDocument(
        text=text,
        hints=hints,
        warnings=warnings,
        default_confidence=92.0,
    )


def parse_msg_file(path: Path) -> ParsedDocument:
    try:
        import extract_msg
    except Exception as exc:  # pragma: no cover - dependency is declared
        raise ExtractionError(f"MSG parsing dependency unavailable: {exc}") from exc
    message = None
    try:
        message = extract_msg.openMsg(str(path), processAttachments=False)
        subject = str(getattr(message, "subject", "") or "")
        sender = str(getattr(message, "sender", "") or "")
        recipients = str(getattr(message, "to", "") or "")
        date_header = str(getattr(message, "date", "") or "")
        body = getattr(message, "body", None)
        if not body:
            raw_html = getattr(message, "htmlBody", None)
            if isinstance(raw_html, bytes):
                raw_html = raw_html.decode("utf-8", errors="replace")
            body = _strip_html(str(raw_html or ""))
        text = _email_text(subject, sender, recipients, date_header, str(body or ""))
    except ExtractionError:
        raise
    except Exception as exc:
        raise ExtractionError(f"Invalid or unreadable MSG file: {exc}") from exc
    finally:
        if message is not None:
            try:
                message.close()
            except Exception:
                pass

    hints: dict[str, str] = {}
    sender_name = _display_name(sender)
    if sender_name:
        hints["counterparty"] = sender_name
    subject_ref = _reference_from_subject(subject)
    if subject_ref:
        hints["trade_reference"] = subject_ref
    return ParsedDocument(
        text=text,
        hints=hints,
        default_confidence=92.0,
    )


def parse_msg_content(content: bytes) -> ParsedDocument:
    with tempfile.NamedTemporaryFile(suffix=".msg", delete=False) as handle:
        handle.write(content)
        temp_path = Path(handle.name)
    try:
        return parse_msg_file(temp_path)
    finally:
        try:
            temp_path.unlink(missing_ok=True)
        except OSError:
            pass


# ---------------------------------------------------------------------------
# SWIFT MT parsing
# ---------------------------------------------------------------------------


def _swift_tags(text: str) -> list[dict[str, str]]:
    tags: list[dict[str, str]] = []
    line_pattern = re.compile(
        r"^\s*:([0-9]{2}[A-Z]?)(?:::([A-Z0-9]{4}))?(?://)?\s*(.*)$"
    )
    for line in normalize_newlines(text).splitlines():
        match = line_pattern.match(line)
        if match:
            tags.append(
                {
                    "tag": match.group(1),
                    "subtag": match.group(2) or "",
                    "value": match.group(3).strip(),
                }
            )
        elif (
            tags
            and line.strip()
            and not line.strip().startswith("{")
            and line.strip() not in {"-", "}", "-}"}
        ):
            tags[-1]["value"] = f"{tags[-1]['value']}\n{line.strip()}".strip()
    return tags


def looks_like_swift(text: str) -> bool:
    tags = _swift_tags(text)
    names = {(item["tag"], item["subtag"]) for item in tags}
    if any(tag in {"20", "20C"} for tag, _ in names) and any(
        tag in {"35B", "32B", "36B", "90A", "90B", "98A"} for tag, _ in names
    ):
        return True
    return "{1:" in text and "{4:" in text and ":20" in text


def _find_swift_tag(
    tags: list[dict[str, str]],
    names: set[str],
    subtags: set[str] | None = None,
) -> dict[str, str] | None:
    for item in tags:
        if item["tag"] in names and (subtags is None or item["subtag"] in subtags):
            return item
    return None


def _single_line(value: str) -> str:
    return " ".join(value.replace("\n", " ").split())


def _swift_currency(value: str) -> str | None:
    cleaned = _single_line(value)
    match = re.match(r"^([A-Z]{3})(?=[0-9.,]|\b)", cleaned)
    if match:
        return match.group(1)
    match = re.search(r"\b(USD|EUR|GBP|JPY|CHF)\b", cleaned)
    return match.group(1) if match else None


def parse_swift_text(text: str) -> ParsedDocument:
    tags = _swift_tags(normalize_newlines(text))
    if not tags:
        raise ExtractionError("No SWIFT tags found in document")
    raw: dict[str, str] = {}
    sources: dict[str, str] = {}
    warnings: list[str] = []

    reference_tag = _find_swift_tag(
        tags, {"20C", "20"}, {"RELA", "TRRF", "SEME", "COMM"}
    ) or _find_swift_tag(tags, {"20C", "20"})
    if reference_tag and reference_tag["value"]:
        raw["trade_reference"] = _single_line(reference_tag["value"]).lstrip("/")
        sources["trade_reference"] = f"swift::{reference_tag['tag']}"

    instrument_tag = _find_swift_tag(tags, {"35B"})
    if instrument_tag and instrument_tag["value"]:
        instrument_value = _single_line(instrument_tag["value"])
        raw["instrument"] = re.sub(r"^ISIN\s+", "ISIN ", instrument_value)
        sources["instrument"] = "swift::35B"
        isin_match = ISIN_PATTERN.search(instrument_value.upper())
        if isin_match:
            raw["instrument_isin"] = isin_match.group(1)
            sources["instrument_isin"] = "swift::35B"

    quantity_tag = _find_swift_tag(tags, {"36B"}) or _find_swift_tag(
        tags, {"19A", "33B"}
    )
    if quantity_tag and quantity_tag["value"]:
        value = _single_line(quantity_tag["value"])
        if "/" in value:
            value = value.rsplit("/", 1)[-1]
        raw["quantity"] = value
        sources["quantity"] = f"swift::{quantity_tag['tag']}"

    price_tag = _find_swift_tag(tags, {"90A", "90B", "90E", "90F", "31G"})
    if price_tag and price_tag["value"]:
        value = _single_line(price_tag["value"])
        if "//" in value:
            value = value.split("//", 1)[-1]
        parts = value.split("/")
        value = parts[-1] if len(parts) > 1 else value
        raw["price"] = value
        sources["price"] = f"swift::{price_tag['tag']}"

    currency_source_tag = None
    for tag in tags:
        if tag["tag"] in {"32B", "33B", "19A", "90B", "90A", "90E", "90F"}:
            code = _swift_currency(tag["value"])
            if code:
                raw["currency"] = code
                sources["currency"] = f"swift::{tag['tag']}"
                currency_source_tag = tag["tag"]
                break
    if currency_source_tag is None and "price" in raw:
        code = _swift_currency(raw["price"])
        if code:
            raw["currency"] = code
            sources["currency"] = "swift::price"

    trade_date_tag = _find_swift_tag(tags, {"98A", "98C", "98E"}, {"TRAD"})
    if trade_date_tag is None:
        trade_date_tag = _find_swift_tag(tags, {"30T"})
    if trade_date_tag and trade_date_tag["value"]:
        raw["trade_date"] = _single_line(trade_date_tag["value"])
        sources["trade_date"] = f"swift::{trade_date_tag['tag']}"

    settlement_tag = _find_swift_tag(tags, {"98A", "98C", "98E"}, {"SETT"})
    if settlement_tag is None:
        settlement_tag = _find_swift_tag(tags, {"30V"})
    if settlement_tag and settlement_tag["value"]:
        raw["settlement_date"] = _single_line(settlement_tag["value"])
        sources["settlement_date"] = f"swift::{settlement_tag['tag']}"

    transaction_tag = _find_swift_tag(tags, {"22A", "22B", "22H", "22F"})
    if transaction_tag and transaction_tag["value"]:
        value = _single_line(transaction_tag["value"]).split("/")[0]
        raw["transaction_type"] = value
        sources["transaction_type"] = f"swift::{transaction_tag['tag']}"

    counterparty_tag = _find_swift_tag(tags, {"50F", "50H"}) or _find_swift_tag(
        tags, {"95P", "95Q", "82A", "87A"}
    )
    if counterparty_tag and counterparty_tag["value"]:
        value = _single_line(counterparty_tag["value"])
        parts = [part.strip() for part in value.split("/") if part.strip()]
        if parts:
            candidate = parts[-1]
            if len(parts) > 1 and len(parts[0]) <= 5 and parts[0].isupper():
                candidate = parts[-1]
            if candidate:
                raw["counterparty"] = candidate
                sources["counterparty"] = f"swift::{counterparty_tag['tag']}"

    if not raw:
        raise ExtractionError("No recognisable SWIFT trade fields found")
    return ParsedDocument(
        text=None,
        pre_extracted=raw,
        pre_sources=sources,
        warnings=warnings,
        default_confidence=98.0,
    )


# ---------------------------------------------------------------------------
# Tabular (XLSX / CSV) parsing
# ---------------------------------------------------------------------------


HEADER_ALIASES: dict[str, str] = {
    "trade reference": "trade_reference",
    "trade ref": "trade_reference",
    "trade reference no": "trade_reference",
    "trade id": "trade_reference",
    "reference": "trade_reference",
    "confirmation reference": "trade_reference",
    "confirmation ref": "trade_reference",
    "instrument": "instrument",
    "instrument security": "instrument",
    "security": "instrument",
    "security description": "instrument",
    "financial instrument": "instrument",
    "instrument name": "instrument_name",
    "security name": "instrument_name",
    "ticker": "instrument_ticker",
    "ticker symbol": "instrument_ticker",
    "symbol": "instrument_ticker",
    "isin": "instrument_isin",
    "isin code": "instrument_isin",
    "counterparty": "counterparty",
    "counterparty name": "counterparty",
    "broker": "counterparty",
    "broker name": "counterparty",
    "executing broker": "counterparty",
    "quantity": "quantity",
    "qty": "quantity",
    "units": "quantity",
    "nominal": "quantity",
    "shares": "quantity",
    "number of shares": "quantity",
    "volume": "quantity",
    "size": "quantity",
    "price": "price",
    "execution price": "price",
    "trade price": "price",
    "unit price": "price",
    "price per unit": "price",
    "rate": "price",
    "currency": "currency",
    "ccy": "currency",
    "trade currency": "currency",
    "trade date": "trade_date",
    "execution date": "trade_date",
    "transaction date": "trade_date",
    "settlement date": "settlement_date",
    "settle date": "settlement_date",
    "value date": "settlement_date",
    "transaction type": "transaction_type",
    "side": "transaction_type",
    "buy sell": "transaction_type",
    "buy/sell": "transaction_type",
    "direction": "transaction_type",
    "trade type": "transaction_type",
}


def normalize_header(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).casefold().replace("&", " and ")
    text = re.sub(r"[^a-z0-9/]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _map_header_row(row: list[Any]) -> dict[int, tuple[str, str]]:
    mapping: dict[int, tuple[str, str]] = {}
    for index, cell in enumerate(row):
        normalized = normalize_header(cell)
        if not normalized:
            continue
        if normalized in HEADER_ALIASES:
            mapping[index] = (HEADER_ALIASES[normalized], str(cell).strip())
            continue
        sanitized = normalized.replace("/", " ")
        sanitized = re.sub(r"\s+", " ", sanitized).strip()
        if sanitized in HEADER_ALIASES:
            mapping[index] = (HEADER_ALIASES[sanitized], str(cell).strip())
    return mapping


def _cell_value(cell: Any) -> str | None:
    if cell is None:
        return None
    if isinstance(cell, datetime):
        return cell.date().isoformat()
    if isinstance(cell, date):
        return cell.isoformat()
    if isinstance(cell, Decimal):
        return format(cell, "f")
    if isinstance(cell, (int, float)) and not isinstance(cell, bool):
        if isinstance(cell, float) and cell.is_integer():
            return str(int(cell))
        return str(cell)
    return clean_raw_value(cell)


def extract_records_from_rows(
    row_sets: list[list[list[Any]]],
    *,
    default_confidence: float = 97.0,
) -> tuple[list[ExtractionResult], list[str]]:
    records: list[ExtractionResult] = []
    warnings: list[str] = []

    for sheet_index, rows in enumerate(row_sets):
        header_row_index: int | None = None
        header_map: dict[int, tuple[str, str]] = {}
        for index, row in enumerate(rows[:15]):
            mapping = _map_header_row(row)
            if len(mapping) >= 2:
                header_row_index = index
                header_map = mapping
                break
        if header_row_index is None:
            warnings.append(
                f"Table {sheet_index + 1}: no recognised header row; skipped"
            )
            continue
        for row_index, row in enumerate(
            rows[header_row_index + 1 :], start=header_row_index + 2
        ):
            if not row or all(cell is None or str(cell).strip() == "" for cell in row):
                continue
            raw: dict[str, Any] = {}
            sources: dict[str, str] = {}
            confidences: dict[str, float] = {}
            filled = 0
            for column_index, (field, header_name) in header_map.items():
                if column_index >= len(row):
                    continue
                value = _cell_value(row[column_index])
                if value is None:
                    continue
                raw[field] = value
                sources[field] = f"table:{sheet_index + 1}:row{row_index}:{header_name}"
                confidences[field] = default_confidence
                filled += 1
            if filled < 2:
                warnings.append(
                    f"Table {sheet_index + 1} row {row_index}: fewer than two "
                    "recognised values; skipped"
                )
                continue
            record = normalize_extraction(
                raw,
                sources=sources,
                confidences=confidences,
                default_confidence=default_confidence,
                extra_issues=[
                    {
                        "field": "document",
                        "code": "table_row",
                        "message": (
                            f"Extracted from table {sheet_index + 1} row {row_index}"
                        ),
                    }
                ],
            )
            records.append(record)

    if not records:
        raise ExtractionError(
            "No trade rows with recognised column headers found in spreadsheet"
        )
    return records, warnings


def parse_spreadsheet(content: bytes) -> ParsedDocument:
    from openpyxl import load_workbook

    try:
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:
        raise ExtractionError(f"Invalid or unreadable XLSX file: {exc}") from exc
    try:
        row_sets = [
            [list(row) for row in sheet.iter_rows(values_only=True)]
            for sheet in workbook.worksheets
        ]
    finally:
        workbook.close()
    return ParsedDocument(row_sets=row_sets, default_confidence=97.0)


def parse_csv(content: bytes) -> ParsedDocument:
    text = normalize_newlines(decode_text_bytes(content))
    sample = text[:4096]
    delimiter = ","
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        delimiter = dialect.delimiter
    except csv.Error:
        pass
    rows = [list(row) for row in csv.reader(io.StringIO(text), delimiter=delimiter)]
    return ParsedDocument(row_sets=[rows], default_confidence=97.0)


def parse_document_content(
    content: bytes,
    *,
    file_name: str,
    document_format: DocumentFormat,
    file_path: Path | None = None,
) -> ParsedDocument:
    if document_format == DocumentFormat.PDF:
        return parse_pdf(content)
    if document_format == DocumentFormat.IMAGE:
        return parse_image(content)
    if document_format == DocumentFormat.XLSX:
        return parse_spreadsheet(content)
    if document_format == DocumentFormat.CSV:
        return parse_csv(content)
    if document_format == DocumentFormat.EML:
        return parse_email(content)
    if document_format == DocumentFormat.MSG:
        if file_path is not None and file_path.exists():
            return parse_msg_file(file_path)
        return parse_msg_content(content)
    if document_format == DocumentFormat.SWIFT:
        return parse_swift_text(decode_text_bytes(content))
    if document_format == DocumentFormat.TXT:
        text = decode_text_bytes(content)
        if looks_like_swift(text):
            return parse_swift_text(text)
        return ParsedDocument(text=normalize_newlines(text), default_confidence=90.0)
    raise ExtractionError(f"Unsupported document format: {document_format}")


def extract_from_parsed(parsed: ParsedDocument) -> list[ExtractionResult]:
    if parsed.pre_extracted is not None:
        from app.services.extraction.text_extractor import normalize_swift_extraction

        record = normalize_swift_extraction(
            parsed.pre_extracted,
            parsed.pre_sources,
            warnings=parsed.warnings,
        )
        return [record]
    if parsed.row_sets:
        records, _ = extract_records_from_rows(
            parsed.row_sets, default_confidence=parsed.default_confidence
        )
        return records
    if parsed.rows:
        records, _ = extract_records_from_rows(
            [parsed.rows], default_confidence=parsed.default_confidence
        )
        return records
    if parsed.text is not None:
        return [
            extract_fields_from_text(
                parsed.text,
                hints=parsed.hints,
                default_confidence=parsed.default_confidence,
            )
        ]
    raise ExtractionError("Document contained no processable content")
