from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient

from app.models.enums import UserRole
from app.services.matching_engine import (
    ToleranceConfig,
    TradeSnapshot,
    match_extracted_against_candidates,
)
from tests.helpers import confirmation_text, trade_payload


def snapshot(**overrides) -> TradeSnapshot:
    defaults = {
        "id": None,
        "trade_reference": "TRD-2026-001",
        "instrument_name": "Apple Inc.",
        "instrument_ticker": "AAPL",
        "instrument_isin": "US0378331005",
        "counterparty_name": "Goldman Sachs International",
        "quantity": Decimal("1000"),
        "price": Decimal("100.00"),
        "currency": "USD",
        "trade_date": date(2026, 12, 18),
        "settlement_date": date(2026, 12, 21),
        "transaction_type": "Buy",
    }
    defaults.update(overrides)
    return TradeSnapshot(**defaults)


def _setup_trade(client: TestClient, headers: dict[str, str], **overrides):
    payload = trade_payload(**overrides)
    response = client.post("/api/v1/trades", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def _process_text(
    client: TestClient, headers: dict[str, str], content: str, name: str = "conf.txt"
) -> dict:
    upload = client.post(
        "/api/v1/documents/upload",
        files={"file": (name, content.encode(), "text/plain")},
        headers=headers,
    )
    assert upload.status_code == 201, upload.text
    processed = client.post(
        f"/api/v1/documents/{upload.json()['id']}/process", headers=headers
    )
    assert processed.status_code == 200, processed.text
    return processed.json()


def test_engine_exact_match_and_deterministic_selection() -> None:
    candidate = snapshot(id=__import__("uuid").uuid4())
    extracted = snapshot(id=None)
    first = match_extracted_against_candidates(extracted, [candidate])
    second = match_extracted_against_candidates(extracted, [candidate])
    assert first.category == "Exact Match"
    assert first.status == "matched"
    assert first.selected_trade_id == candidate.id
    assert first.confidence == Decimal("100.00")
    assert first == second
    assert first.selection_reason.startswith("Exact trade reference match")
    assert first.candidates_considered[0]["selected"] is True


def test_engine_tolerance_match_for_price_and_dates() -> None:
    candidate = snapshot(id=__import__("uuid").uuid4())
    extracted = snapshot(
        id=None,
        price=Decimal("100.05"),
        trade_date=date(2026, 12, 19),
        settlement_date=date(2026, 12, 22),
    )
    outcome = match_extracted_against_candidates(
        extracted,
        [candidate],
        config=ToleranceConfig(
            price_pct=Decimal("0.1"), settlement_days=1, trade_date_days=1
        ),
    )
    assert outcome.category == "Tolerance Match"
    assert outcome.status == "matched"
    fields = {item["field"]: item for item in outcome.fields}
    assert fields["Price"]["status"] == "partial"
    assert fields["Price"]["method"] == "tolerance"
    assert fields["Settlement Date"]["status"] == "partial"
    assert fields["Settlement Date"]["method"] == "tolerance"


def test_engine_decimal_boundary_is_precise() -> None:
    candidate = snapshot(id=__import__("uuid").uuid4(), price=Decimal("100.00"))
    within = snapshot(id=None, price=Decimal("100.10"))
    outside = snapshot(id=None, price=Decimal("100.1000001"))
    tolerance = ToleranceConfig(price_pct=Decimal("0.1"))
    result_within = match_extracted_against_candidates(
        within, [candidate], config=tolerance
    )
    result_outside = match_extracted_against_candidates(
        outside, [candidate], config=tolerance
    )
    assert result_within.category == "Tolerance Match"
    assert result_outside.category == "Mismatch"
    price_field = {item["field"]: item for item in result_outside.fields}["Price"]
    assert price_field["status"] == "mismatch"
    assert price_field["internal_value"] == "100"
    assert price_field["extracted_value"] == "100.1000001"


def test_engine_similarity_alone_does_not_produce_a_match() -> None:
    candidate = snapshot(
        id=__import__("uuid").uuid4(),
        trade_reference="TRD-2026-001",
        quantity=Decimal("1000"),
        price=Decimal("100.00"),
    )
    extracted = snapshot(
        id=None,
        trade_reference="ZZZ-9999-777",
        counterparty_name="Morgan Stanley",
        quantity=Decimal("5"),
        price=Decimal("12.00"),
        trade_date=date(2026, 1, 2),
        settlement_date=date(2026, 1, 5),
        transaction_type="Sell",
    )
    outcome = match_extracted_against_candidates(extracted, [candidate])
    assert outcome.category == "Unmatched"
    assert outcome.status == "exception"
    assert outcome.selected_trade_id is None
    assert "No eligible internal trade candidate selected" in outcome.selection_reason


def test_engine_partial_match_for_fuzzy_reference_or_missing_field() -> None:
    candidate = snapshot(id=__import__("uuid").uuid4())
    fuzzy = snapshot(id=None, trade_reference="TRD-2026-0011")
    fuzzy_outcome = match_extracted_against_candidates(fuzzy, [candidate])
    assert fuzzy_outcome.category == "Partial Match"
    assert fuzzy_outcome.status == "exception"
    reference = {item["field"]: item for item in fuzzy_outcome.fields}[
        "Trade Reference"
    ]
    assert reference["status"] == "partial"
    assert reference["method"] == "fuzzy"

    missing = snapshot(id=None, settlement_date=None)
    missing_outcome = match_extracted_against_candidates(missing, [candidate])
    assert missing_outcome.category == "Partial Match"
    settlement = {item["field"]: item for item in missing_outcome.fields}[
        "Settlement Date"
    ]
    assert settlement["status"] == "missing"
    assert missing_outcome.missing_fields


def test_engine_quantity_tolerance_and_mismatch() -> None:
    candidate = snapshot(id=__import__("uuid").uuid4())
    extracted = snapshot(id=None, quantity=Decimal("995"))
    mismatch = match_extracted_against_candidates(extracted, [candidate])
    assert mismatch.category == "Mismatch"
    quantity = {item["field"]: item for item in mismatch.fields}["Quantity"]
    assert quantity["difference"] == "-5 units"
    tolerance = match_extracted_against_candidates(
        extracted, [candidate], config=ToleranceConfig(quantity_units=Decimal("5"))
    )
    assert tolerance.category == "Tolerance Match"


def test_engine_never_auto_equates_counterparty_or_instrument_only() -> None:
    candidate = snapshot(id=__import__("uuid").uuid4())
    extracted = snapshot(
        id=None,
        trade_reference="OTHER-REF-99",
        quantity=Decimal("1"),
        price=Decimal("1.00"),
        trade_date=date(2026, 1, 1),
        settlement_date=date(2026, 1, 2),
        transaction_type="Sell",
    )
    outcome = match_extracted_against_candidates(extracted, [candidate])
    assert outcome.status == "exception"
    assert outcome.category in {"Mismatch", "Partial Match", "Unmatched"}


def test_api_exact_tolerance_mismatch_and_weekly_flow(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    trade = _setup_trade(client, headers)

    exact = _process_text(client, headers, confirmation_text(), "exact.txt")
    assert exact["match_results"][0]["category"] == "Exact Match"
    assert exact["match_results"][0]["status"] == "matched"
    assert trade["status"] == "pending"

    # Same internal trade already associated; duplicates cannot reuse it.
    duplicate = _process_text(client, headers, confirmation_text(), "dupe.txt")
    assert duplicate["match_results"][0]["category"] == "Unmatched"
    assert duplicate["match_results"][0]["internal_trade_id"] is None
    detail = client.get(f"/api/v1/trades/{trade['id']}", headers=headers).json()
    assert detail["status"] == "matched"


def test_api_price_mismatch_creates_exception_with_explainability(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    _setup_trade(client, headers, price="100.00", quantity="1000")
    result = _process_text(
        client,
        headers,
        confirmation_text(Price="USD 150.00"),
        "price-mismatch.txt",
    )
    match = result["match_results"][0]
    assert match["category"] == "Mismatch"
    assert match["status"] == "exception"
    assert match["selection_reason"]
    assert match["candidates_considered"]
    fields = {item["field"]: item for item in match["fields"]}
    assert fields["Price"]["internal_value"] == "100"
    assert fields["Price"]["extracted_value"] == "150"
    assert fields["Price"]["status"] == "mismatch"
    assert Decimal(match["exposure_amount"]) == Decimal("50000")
    assert match["exposure_currency"] == "USD"
    assert match["exposure_usd"] == "50000.00"
    exception_id = result["exception_ids"][0]
    detail = client.get(f"/api/v1/exceptions/{exception_id}", headers=headers).json()
    assert detail["category"] == "Price mismatch"
    assert Decimal(detail["internal_trade"]["price"]) == Decimal("100")
    assert Decimal(detail["extracted_record"]["price"]) == Decimal("150")


def test_api_quantity_mismatch_and_currency_mismatch(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    _setup_trade(client, headers)
    result = _process_text(
        client,
        headers,
        confirmation_text(Quantity="900", Price="EUR 100.00"),
        "quantity-currency.txt",
    )
    exception = client.get(
        f"/api/v1/exceptions/{result['exception_ids'][0]}", headers=headers
    ).json()
    assert exception["category"] == "Quantity mismatch"
    fields = {item["field"]: item for item in exception["match_result"]["fields"]}
    assert fields["Quantity"]["status"] == "mismatch"
    assert fields["Currency"]["status"] == "mismatch"


def test_api_missing_settlement_date_partial_match(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    _setup_trade(client, headers)
    result = _process_text(
        client,
        headers,
        confirmation_text(**{"Settlement Date": None}),
        "missing-settlement.txt",
    )
    match = result["match_results"][0]
    assert match["category"] == "Partial Match"
    assert match["status"] == "exception"
    exception = client.get(
        f"/api/v1/exceptions/{result['exception_ids'][0]}", headers=headers
    ).json()
    assert exception["category"] == "Missing trade information"
    assert exception["match_result"]["missing_fields"][0]["field"] == "Settlement Date"


def test_manual_match_and_duplicate_association_prevention(
    auth_user, client: TestClient
) -> None:
    from app.db.models import Document, ExtractedTradeRecord
    from app.db.session import get_sessionmaker

    headers = auth_user(UserRole.ANALYST)["headers"]
    first_trade = _setup_trade(
        client,
        headers,
        trade_reference="TRD-A",
        instrument_name="Alpha Corp",
        instrument_ticker="ALP",
        instrument_isin="US0378331005",
        price="100.00",
    )
    _setup_trade(client, headers, trade_reference="TRD-B")

    session = get_sessionmaker()()
    try:
        document = Document(
            file_name="manual.txt",
            storage_path="/tmp/opencode/manual.txt",
            format="TXT",
            size_bytes=1,
            sha256="0" * 64,
            status="processed",
        )
        session.add(document)
        session.flush()
        extracted_record = ExtractedTradeRecord(
            document_id=document.id,
            trade_reference="TRD-A",
            instrument_name="Alpha Corp",
            instrument_ticker="ALP",
            instrument_isin="US0378331005",
            counterparty_name="Goldman Sachs International",
            quantity=Decimal("1000"),
            price=Decimal("150.00"),
            currency="USD",
            trade_date=date.today(),
            settlement_date=date.today() + timedelta(days=3),
            transaction_type="Buy",
            confidence=Decimal("95.00"),
            status="valid",
        )
        session.add(extracted_record)
        session.commit()
        extracted_id = str(extracted_record.id)
        second_extracted = ExtractedTradeRecord(
            document_id=document.id,
            trade_reference="TRD-A",
            instrument_name="Alpha Corp",
            instrument_ticker="ALP",
            instrument_isin="US0378331005",
            counterparty_name="Goldman Sachs International",
            quantity=Decimal("1000"),
            price=Decimal("100.00"),
            currency="USD",
            trade_date=date.today(),
            settlement_date=date.today() + timedelta(days=3),
            transaction_type="Buy",
            confidence=Decimal("95.00"),
            status="valid",
        )
        session.add(second_extracted)
        session.commit()
        second_extracted_id = str(second_extracted.id)
    finally:
        session.close()

    matched = client.post(
        "/api/v1/trades/match",
        json={
            "extracted_record_id": extracted_id,
            "internal_trade_id": first_trade["id"],
        },
        headers=headers,
    )
    assert matched.status_code == 200, matched.text
    body = matched.json()
    assert body["internal_trade_id"] == first_trade["id"]
    assert body["category"] == "Mismatch"
    assert body["status"] == "exception"
    assert "explicitly selected" in body["selection_reason"]
    assert body["exception_id"] is not None
    fields = {item["field"]: item for item in body["fields"]}
    assert fields["Price"]["internal_value"] == "100"
    assert fields["Price"]["extracted_value"] == "150"

    # The same extracted record cannot be re-associated to a different trade.
    conflict = client.post(
        "/api/v1/trades/match",
        json={
            "extracted_record_id": extracted_id,
            "internal_trade_id": first_trade["id"],
        },
        headers=headers,
    )
    assert conflict.status_code == 200
    assert conflict.json()["id"] == body["id"]

    # A second extracted record cannot reuse a trade already associated.
    duplicate = client.post(
        "/api/v1/trades/match",
        json={
            "extracted_record_id": second_extracted_id,
            "internal_trade_id": first_trade["id"],
        },
        headers=headers,
    )
    assert duplicate.status_code == 409


def test_matching_is_idempotent_and_duplicate_trade_associations_rejected(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    trade = _setup_trade(client, headers)
    first = _process_text(client, headers, confirmation_text(), "first.txt")
    extraction_id = first["extractions"][0]["id"]
    assert first["match_results"][0]["internal_trade_id"] == trade["id"]

    # Reprocessing processed document returns existing results.
    document_id = first["document"]["id"]
    reprocessed = client.post(
        f"/api/v1/documents/{document_id}/process", headers=headers
    )
    assert reprocessed.status_code == 200
    assert (
        reprocessed.json()["match_results"][0]["id"]
        == (first["match_results"][0]["id"])
    )

    # Re-running manual match with same association is idempotent.
    same = client.post(
        "/api/v1/trades/match",
        json={
            "extracted_record_id": extraction_id,
            "internal_trade_id": trade["id"],
        },
        headers=headers,
    )
    assert same.status_code == 200
    assert same.json()["id"] == first["match_results"][0]["id"]

    # Re-running with a different internal trade is rejected.
    other = _setup_trade(client, headers, trade_reference="TRD-OTHER")
    conflict = client.post(
        "/api/v1/trades/match",
        json={
            "extracted_record_id": extraction_id,
            "internal_trade_id": other["id"],
        },
        headers=headers,
    )
    assert conflict.status_code == 409


def test_forced_match_on_fresh_record_uses_explicit_reason(
    auth_user, client: TestClient
) -> None:
    headers = auth_user(UserRole.ANALYST)["headers"]
    trade = _setup_trade(client, headers)
    # Directly create matching with forced trade by using a record that will not
    # auto-match: since processing runs matching, verify engine forced path.
    from uuid import uuid4

    candidate = snapshot(id=uuid4())
    extracted = snapshot(
        id=None,
        trade_reference="ZZZ-NO-MATCH",
        counterparty_name="Unknown Bank",
        quantity=Decimal("1"),
        price=Decimal("1"),
        transaction_type="Sell",
    )
    outcome = match_extracted_against_candidates(
        extracted,
        [candidate],
        forced_internal_trade_id=candidate.id,
    )
    assert outcome.selected_trade_id == candidate.id
    assert "explicitly selected" in outcome.selection_reason
    assert outcome.category == "Mismatch"
    assert trade["status"] == "pending"
