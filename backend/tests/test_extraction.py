import io
from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from openpyxl import Workbook

from app.models.enums import DocumentFormat, UserRole
from app.services.extraction.parsers import parse_document_content
from app.services.extraction.parsing import (
    is_valid_isin,
    parse_date_value,
    parse_decimal_value,
)
from tests.helpers import (
    confirmation_csv,
    confirmation_text,
    make_simple_pdf,
    swift_confirmation,
)


def _process(
    client: TestClient,
    headers: dict[str, str],
    file_name: str,
    content: bytes,
    content_type: str = "application/octet-stream",
) -> dict:
    upload = client.post(
        "/api/v1/documents/upload",
        files={"file": (file_name, content, content_type)},
        headers=headers,
    )
    assert upload.status_code == 201, upload.text
    processed = client.post(
        f"/api/v1/documents/{upload.json()['id']}/process",
        headers=headers,
    )
    assert processed.status_code == 200, processed.text
    return processed.json()


def test_text_extraction_and_forwarding_to_matching(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    headers = analyst["headers"]
    trade = client.post(
        "/api/v1/trades",
        json={
            "trade_reference": "TRD-2026-001",
            "instrument_name": "Apple Inc.",
            "instrument_ticker": "AAPL",
            "instrument_isin": "US0378331005",
            "counterparty": "Goldman Sachs International",
            "quantity": "1000",
            "price": "100.00",
            "currency": "USD",
            "trade_date": date.today().isoformat(),
            "settlement_date": (date.today() + timedelta(days=3)).isoformat(),
            "transaction_type": "Buy",
        },
        headers=headers,
    )
    assert trade.status_code == 201, trade.text

    result = _process(
        client,
        headers,
        "confirmation.txt",
        confirmation_text().encode(),
        "text/plain",
    )
    assert result["document"]["status"] == "processed"
    assert len(result["extractions"]) == 1
    extraction = result["extractions"][0]
    assert extraction["trade_reference"] == "TRD-2026-001"
    assert extraction["instrument_isin"] == "US0378331005"
    assert extraction["instrument_ticker"] == "AAPL"
    assert Decimal(extraction["quantity"]) == Decimal("1000")
    assert Decimal(extraction["price"]) == Decimal("100.00")
    assert extraction["status"] == "valid"
    assert extraction["field_sources"]["trade_reference"].startswith("label:")
    assert extraction["confidence"] != "0.00"
    assert len(result["match_results"]) == 1
    match = result["match_results"][0]
    assert match["category"] == "Exact Match"
    assert match["status"] == "matched"
    assert result["exception_ids"] == []


def test_missing_fields_are_explicit_and_create_exception(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    content = (
        b"Trade Reference: TRD-2026-099\n"
        b"Instrument: Microsoft Corporation (MSFT)\n"
        b"Counterparty: Morgan Stanley\n"
        b"Quantity: 50\n"
        b"Price: USD 400.00\n"
        b"Trade Date: 2026-12-18\n"
        b"Transaction Type: Buy\n"
    )
    result = _process(client, headers, "missing.txt", content, "text/plain")
    extraction = result["extractions"][0]
    assert extraction["status"] == "incomplete"
    assert "settlement_date" in extraction["missing_fields"]
    assert result["match_results"][0]["category"] == "Unmatched"
    assert result["match_results"][0]["status"] == "exception"
    assert len(result["exception_ids"]) == 1

    exception = client.get(
        f"/api/v1/exceptions/{result['exception_ids'][0]}", headers=headers
    )
    assert exception.status_code == 200
    detail = exception.json()
    assert detail["category"] == "Unmatched confirmation"
    assert detail["extracted_record"]["missing_fields"] == ["settlement_date"]
    assert detail["risk_score"] > 0
    assert "Rule-based risk score" in detail["risk_reason"]


def test_malformed_and_ambiguous_values_are_not_guessed(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    content = (
        b"Trade Reference: TRD-2026-BAD\n"
        b"Instrument: Apple Inc. ISIN US0378331000\n"
        b"Counterparty: Goldman Sachs\n"
        b"Quantity: twelve\n"
        b"Price: 105.00\n"
        b"Currency: USD\n"
        b"Trade Date: 03/04/2026\n"
        b"Settlement Date: 2026-13-45\n"
        b"Transaction Type: Hold\n"
    )
    result = _process(client, headers, "bad.txt", content, "text/plain")
    extraction = result["extractions"][0]
    assert extraction["status"] == "incomplete"
    assert extraction["quantity"] is None
    assert extraction["trade_date"] is None
    assert extraction["settlement_date"] is None
    assert extraction["transaction_type"] is None
    assert extraction["instrument_isin"] is None
    codes = {(issue["field"], issue["code"]) for issue in extraction["issues"]}
    assert ("quantity", "malformed_quantity") in codes
    assert ("trade_date", "ambiguous_date") in codes
    assert ("settlement_date", "malformed_date") in codes
    assert ("transaction_type", "malformed_transaction_type") in codes
    assert ("instrument_isin", "invalid_isin") in codes
    assert extraction["raw_fields"]["instrument"] == ("Apple Inc. ISIN US0378331000")


def test_pdf_digital_extraction(auth_user, client: TestClient) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    lines = confirmation_text().strip().splitlines()
    pdf = make_simple_pdf(lines)
    result = _process(client, headers, "confirmation.pdf", pdf, "application/pdf")
    assert result["document"]["status"] == "processed"
    assert result["document"]["ocr_applied"] is False
    assert result["document"]["page_count"] == 1
    extraction = result["extractions"][0]
    assert extraction["status"] == "valid"
    assert extraction["trade_reference"] == "TRD-2026-001"


def test_csv_and_xlsx_multi_record_extraction(auth_user, client: TestClient) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    csv_rows = [
        {
            "Trade Reference": "TRD-CSV-001",
            "Instrument": "Apple Inc. (AAPL)",
            "Counterparty": "Goldman Sachs",
            "Quantity": "10",
            "Price": "100.00",
            "Currency": "USD",
            "Trade Date": "2026-12-18",
            "Settlement Date": "2026-12-21",
            "Transaction Type": "Buy",
        },
        {
            "Trade Reference": "TRD-CSV-002",
            "Instrument": "Microsoft Corp (MSFT)",
            "Counterparty": "Morgan Stanley",
            "Quantity": "20",
            "Price": "200.00",
            "Currency": "USD",
            "Trade Date": "2026-12-18",
            "Settlement Date": "2026-12-21",
            "Transaction Type": "Sell",
        },
    ]
    result = _process(
        client, headers, "trades.csv", confirmation_csv(csv_rows), "text/csv"
    )
    assert len(result["extractions"]) == 2
    assert {item["trade_reference"] for item in result["extractions"]} == {
        "TRD-CSV-001",
        "TRD-CSV-002",
    }
    assert all(item["status"] == "valid" for item in result["extractions"])
    assert all(item["category"] == "Unmatched" for item in result["match_results"])

    workbook = Workbook()
    sheet = workbook.active
    assert sheet is not None
    sheet.title = "Confirmations"
    sheet.append(["Counterparty", "Price", "Quantity", "Trade Reference"])
    sheet.append(["Goldman Sachs", 100.5, 10, "TRD-XLSX-001"])
    buffer = io.BytesIO()
    workbook.save(buffer)
    xlsx_result = _process(
        client,
        headers,
        "trades.xlsx",
        buffer.getvalue(),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    assert len(xlsx_result["extractions"]) == 1
    extraction = xlsx_result["extractions"][0]
    assert extraction["trade_reference"] == "TRD-XLSX-001"
    assert Decimal(extraction["quantity"]) == Decimal("10")
    assert Decimal(extraction["price"]) == Decimal("100.5")
    assert extraction["status"] == "incomplete"
    assert extraction["field_sources"]["quantity"].startswith("table:1:")


def test_email_extraction_uses_subject_and_sender_hints(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    raw_email = (
        b"From: Alex Morgan <alex.morgan@broker.example>\r\n"
        b"To: ops@tradesync.example\r\n"
        b"Subject: Trade confirmation TRD-EML-123\r\n"
        b"Date: Fri, 18 Dec 2026 10:00:00 +0000\r\n"
        b"MIME-Version: 1.0\r\n"
        b"Content-Type: text/plain; charset=utf-8\r\n"
        b"\r\n"
        b"Instrument: Apple Inc. (AAPL)\r\n"
        b"Quantity: 25\r\n"
        b"Price: 180.25 USD\r\n"
        b"Trade Date: 2026-12-18\r\n"
        b"Settlement Date: 2026-12-22\r\n"
        b"Side: Buy\r\n"
    )
    result = _process(client, headers, "message.eml", raw_email, "message/rfc822")
    extraction = result["extractions"][0]
    assert extraction["trade_reference"] == "TRD-EML-123"
    assert extraction["field_sources"]["trade_reference"] == "hint:trade_reference"
    assert extraction["counterparty_name"] == "Alex Morgan"
    assert extraction["field_sources"]["counterparty"] == "hint:counterparty"
    assert extraction["currency"] == "USD"
    assert extraction["status"] == "valid"


def test_swift_extraction(auth_user, client: TestClient) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    result = _process(
        client, headers, "confirmation.swift", swift_confirmation(), "text/plain"
    )
    extraction = result["extractions"][0]
    assert extraction["trade_reference"] == "TRD-2026-001"
    assert extraction["instrument_isin"] == "US0378331005"
    assert extraction["instrument_name"] == "APPLE INC"
    assert Decimal(extraction["quantity"]) == Decimal("1000")
    assert Decimal(extraction["price"]) == Decimal("100.00")
    assert extraction["currency"] == "USD"
    assert extraction["trade_date"] == date.today().isoformat()
    assert (
        extraction["settlement_date"] == (date.today() + timedelta(days=3)).isoformat()
    )
    assert extraction["transaction_type"] == "Buy"
    assert extraction["counterparty_name"] == "GOLDMAN SACHS INTERNATIONAL"
    assert extraction["status"] == "valid"
    assert extraction["field_sources"]["trade_reference"] == "swift::20C"


def test_upload_validation_rejects_unsupported_and_invalid_documents(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.VIEWER)["headers"]
    reviewer = auth_user(UserRole.ANALYST)["headers"]

    wrong_extension = client.post(
        "/api/v1/documents/upload",
        files={"file": ("script.exe", b"malware", "application/octet-stream")},
        headers=reviewer,
    )
    assert wrong_extension.status_code == 415

    disguised_extension = client.post(
        "/api/v1/documents/upload",
        files={"file": ("script.exe", b"plain looking", "text/plain")},
        headers=reviewer,
    )
    assert disguised_extension.status_code == 415

    spoofed_pdf = client.post(
        "/api/v1/documents/upload",
        files={"file": ("fake.pdf", b"not a pdf", "application/pdf")},
        headers=reviewer,
    )
    assert spoofed_pdf.status_code == 415

    empty = client.post(
        "/api/v1/documents/upload",
        files={"file": ("empty.txt", b"", "text/plain")},
        headers=reviewer,
    )
    assert empty.status_code == 422

    unicode_name = client.post(
        "/api/v1/documents/upload",
        files={"file": ("../../evil.txt", b"hello", "text/plain")},
        headers=reviewer,
    )
    assert unicode_name.status_code == 201
    assert unicode_name.json()["file_name"] == "evil.txt"

    assert client.get("/api/v1/documents", headers=headers).status_code == 200


def test_failed_extraction_is_recorded_and_no_trade_is_created(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "unrelated.txt",
                b"This document contains no trade information at all.",
                "text/plain",
            )
        },
        headers=headers,
    )
    assert upload.status_code == 201
    document_id = upload.json()["id"]
    processed = client.post(f"/api/v1/documents/{document_id}/process", headers=headers)
    assert processed.status_code == 422
    document = client.get(f"/api/v1/documents/{document_id}", headers=headers).json()
    assert document["status"] == "failed"
    assert document["error_message"]

    audit = client.get(
        "/api/v1/audit-logs",
        params={"event_type": "Extraction failed"},
        headers=headers,
    ).json()
    assert audit["total"] == 1
    assert client.get("/api/v1/trades", headers=headers).json()["total"] == 0


def test_parsing_helpers_decimal_dates_isin() -> None:
    assert parse_decimal_value("USD 1,234.50") == parse_decimal_value("1,234.50")
    assert str(parse_decimal_value("1,234.50")) == "1234.50"
    assert str(parse_decimal_value("USD100,00")) == "100.00"
    assert str(parse_decimal_value("1.234,56")) == "1234.56"
    parsed, error, _ = parse_date_value("2026-12-18")
    assert parsed == date(2026, 12, 18) and error is None
    parsed, error, _ = parse_date_value("03/04/2026")
    assert parsed is None and error == "ambiguous_date"
    parsed, error, _ = parse_date_value("18/12/2026")
    assert parsed == date(2026, 12, 18) and error is None
    assert is_valid_isin("US0378331005")
    assert not is_valid_isin("US0378331000")


def test_parser_dispatch_wrong_format_raises() -> None:
    import pytest

    from app.core.errors import ExtractionError

    with pytest.raises(ExtractionError):
        parse_document_content(
            b"not a pdf", file_name="x.pdf", document_format=DocumentFormat.PDF
        )


def test_scanned_pdf_uses_ocr_fallback(
    monkeypatch, auth_user, client: TestClient
) -> None:
    import pytesseract

    headers = auth_user(UserRole.ANALYST)["headers"]
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda image, lang=None: confirmation_text(),
    )
    result = _process(
        client,
        headers,
        "scanned.pdf",
        make_simple_pdf([]),
        "application/pdf",
    )
    assert result["document"]["status"] == "processed"
    assert result["document"]["ocr_applied"] is True
    extraction = result["extractions"][0]
    assert extraction["status"] == "valid"
    assert extraction["trade_reference"] == "TRD-2026-001"


def test_image_upload_uses_ocr(monkeypatch, auth_user, client: TestClient) -> None:
    import pytesseract
    from PIL import Image

    headers = auth_user(UserRole.ANALYST)["headers"]
    monkeypatch.setattr(
        pytesseract,
        "image_to_string",
        lambda image, lang=None: confirmation_text(),
    )
    buffer = io.BytesIO()
    Image.new("RGB", (64, 64), "white").save(buffer, format="PNG")
    result = _process(
        client,
        headers,
        "confirmation.png",
        buffer.getvalue(),
        "image/png",
    )
    assert result["document"]["format"] == "IMAGE"
    assert result["document"]["ocr_applied"] is True
    assert result["document"]["page_count"] == 1
    assert result["extractions"][0]["trade_reference"] == "TRD-2026-001"


def test_msg_parsing_uses_extract_msg(
    monkeypatch, auth_user, client: TestClient
) -> None:
    import extract_msg

    class FakeMessage:
        subject = "Trade confirmation TRD-MSG-001"
        sender = "Jane Doe <jane.doe@broker.example>"
        to = "ops@tradesync.example"
        date = "Fri, 18 Dec 2026 10:00:00 +0000"
        body = (
            "Instrument: Apple Inc. (AAPL)\n"
            "Quantity: 40\n"
            "Price: USD 181.50\n"
            "Trade Date: 2026-12-18\n"
            "Settlement Date: 2026-12-22\n"
            "Side: Sell\n"
        )
        htmlBody = None

        def close(self) -> None:
            return None

    monkeypatch.setattr(extract_msg, "openMsg", lambda *args, **kwargs: FakeMessage())
    headers = auth_user(UserRole.ANALYST)["headers"]
    result = _process(
        client,
        headers,
        "message.msg",
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 512,
        "application/vnd.ms-outlook",
    )
    extraction = result["extractions"][0]
    assert extraction["trade_reference"] == "TRD-MSG-001"
    assert extraction["counterparty_name"] == "Jane Doe"
    assert extraction["status"] == "valid"


def test_oversized_upload_is_rejected(auth_user, client: TestClient) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    oversized = b"a" * (10 * 1024 * 1024 + 1)
    response = client.post(
        "/api/v1/documents/upload",
        files={"file": ("large.txt", oversized, "text/plain")},
        headers=headers,
    )
    assert response.status_code == 413


def test_document_source_type_classification_and_internal_matching_skip(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    internal_upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "internal-book.txt",
                confirmation_text().encode(),
                "text/plain",
            )
        },
        data={"source_type": "internal"},
        headers=headers,
    )
    assert internal_upload.status_code == 201, internal_upload.text
    internal_doc = internal_upload.json()
    assert internal_doc["source_type"] == "internal"

    external_upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "broker-confirmation.txt",
                confirmation_text().encode(),
                "text/plain",
            )
        },
        headers=headers,
    )
    assert external_upload.status_code == 201, external_upload.text
    assert external_upload.json()["source_type"] == "external"

    bad_source = client.post(
        "/api/v1/documents/upload",
        files={"file": ("bad.txt", b"hello", "text/plain")},
        data={"source_type": "unknown"},
        headers=headers,
    )
    assert bad_source.status_code == 422

    internal_filter = client.get(
        "/api/v1/documents?source_type=internal", headers=headers
    )
    assert internal_filter.status_code == 200
    assert [item["id"] for item in internal_filter.json()["items"]] == [
        internal_doc["id"]
    ]

    processed = client.post(
        f"/api/v1/documents/{internal_doc['id']}/process", headers=headers
    )
    assert processed.status_code == 200, processed.text
    result = processed.json()
    assert result["document"]["status"] == "processed"
    assert len(result["extractions"]) == 1
    assert result["match_results"] == []
    assert result["exception_ids"] == []
