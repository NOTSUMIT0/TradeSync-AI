from decimal import Decimal

from fastapi.testclient import TestClient

from app.models.enums import UserRole
from tests.helpers import confirmation_text, trade_payload


def _process_text(
    client: TestClient, headers: dict[str, str], content: str, name: str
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


def _create_mismatch_exception(
    client: TestClient, headers: dict[str, str], **trade_overrides
) -> tuple[dict, dict]:
    trade_response = client.post(
        "/api/v1/trades",
        json=trade_payload(**trade_overrides),
        headers=headers,
    )
    assert trade_response.status_code == 201, trade_response.text
    trade = trade_response.json()
    upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "conf.txt",
                confirmation_text(Price="USD 175.00").encode(),
                "text/plain",
            )
        },
        headers=headers,
    )
    assert upload.status_code == 201, upload.text
    processed = client.post(
        f"/api/v1/documents/{upload.json()['id']}/process", headers=headers
    )
    assert processed.status_code == 200, processed.text
    body = processed.json()
    assert len(body["exception_ids"]) == 1
    exception = client.get(
        f"/api/v1/exceptions/{body['exception_ids'][0]}", headers=headers
    ).json()
    return trade, exception


def test_exception_assign_approve_resolve_workflow_and_audit(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    approver = auth_user(UserRole.ADMIN)
    headers = analyst["headers"]

    trade, exception = _create_mismatch_exception(client, headers)
    exception_id = exception["id"]
    assert exception["status"] == "open"
    assert exception["category"] == "Price mismatch"
    assert exception["approval_status"] == "pending"

    assigned = client.post(
        f"/api/v1/exceptions/{exception_id}/assign",
        json={"reviewer_id": analyst["id"], "note": "Please investigate"},
        headers=manager["headers"],
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["status"] == "in_review"
    assert assigned.json()["assigned_to_id"] == analyst["id"]
    assert assigned.json()["assigned_to_name"] == analyst["full_name"]

    # Resolve with correction requires approval and manager/admin permission.
    unresolved = client.post(
        f"/api/v1/exceptions/{exception_id}/resolve",
        json={"resolution_note": "try early", "apply_correction": True},
        headers=headers,
    )
    assert unresolved.status_code == 403

    essay = client.post(
        f"/api/v1/exceptions/{exception_id}/resolve",
        json={
            "resolution_note": "analyst cannot apply correction",
            "apply_correction": True,
        },
        headers=manager["headers"],
    )
    assert essay.status_code == 409

    approved = client.post(
        f"/api/v1/exceptions/{exception_id}/approve",
        json={"note": "Broker confirmation verified"},
        headers=approver["headers"],
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["approval_status"] == "approved"
    assert approved.json()["approved_by_id"] == approver["id"]

    # Same approver cannot apply correction under dual approval.
    same_person = client.post(
        f"/api/v1/exceptions/{exception_id}/resolve",
        json={
            "resolution_note": "apply correction",
            "apply_correction": True,
            "resolution_action": "correct_internal_trade",
        },
        headers=approver["headers"],
    )
    assert same_person.status_code == 403

    # Different ops manager applies the approved correction.
    resolved = client.post(
        f"/api/v1/exceptions/{exception_id}/resolve",
        json={
            "resolution_note": "Internal price corrected to broker confirmation",
            "apply_correction": True,
            "resolution_action": "correct_internal_trade",
        },
        headers=manager["headers"],
    )
    assert resolved.status_code == 200, resolved.text
    result = resolved.json()
    assert result["status"] == "resolved"
    assert result["resolution_action"] == "correct_internal_trade"
    assert result["resolution_note"] == (
        "Internal price corrected to broker confirmation"
    )
    assert result["resolved_by_id"] == manager["id"]
    assert result["resolved_by_name"] == manager["full_name"]

    updated_trade = client.get(f"/api/v1/trades/{trade['id']}", headers=headers).json()
    assert Decimal(updated_trade["price"]) == Decimal("175.00")
    assert updated_trade["status"] == "matched"

    # Resolved exception cannot be resolved again.
    again = client.post(
        f"/api/v1/exceptions/{exception_id}/resolve",
        json={"resolution_note": "duplicate"},
        headers=manager["headers"],
    )
    assert again.status_code == 409

    # Audit history includes user, assignment, approval, resolution and
    # trade correction events with before/after values.
    audit = client.get(
        "/api/v1/audit-logs",
        params={"page_size": 100},
        headers=headers,
    ).json()
    event_types = {item["event_type"] for item in audit["items"]}
    assert {
        "Trade created",
        "Document uploaded",
        "Extraction completed",
        "Matching completed",
        "Exception created",
        "Reviewer assigned",
        "Approval granted",
        "Exception resolved",
        "Trade correction applied",
    } <= event_types
    correction = next(
        item
        for item in audit["items"]
        if item["event_type"] == "Trade correction applied"
    )
    assert Decimal(correction["metadata_json"]["before"]["price"]) == Decimal("100.00")
    assert Decimal(correction["metadata_json"]["after"]["price"]) == Decimal("175.00")

    # Original extracted values are preserved in the extracted record.
    detail = client.get(f"/api/v1/exceptions/{exception_id}", headers=headers).json()
    assert Decimal(detail["extracted_record"]["price"]) == Decimal("175.00")
    assert detail["match_result"]["fields"]


def test_exception_without_correction_can_be_resolved_by_analyst(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    trade, exception = _create_mismatch_exception(client, analyst["headers"])
    resolved = client.post(
        f"/api/v1/exceptions/{exception['id']}/resolve",
        json={
            "resolution_note": "Accepted known timing difference",
            "resolution_action": "accepted",
        },
        headers=analyst["headers"],
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    trade_after = client.get(
        f"/api/v1/trades/{trade['id']}", headers=analyst["headers"]
    ).json()
    assert Decimal(trade_after["price"]) == Decimal("100.00")
    assert manager["id"]


def test_exception_listing_filters_and_detail_shapes(
    auth_user, client: TestClient
) -> None:
    manager = auth_user(UserRole.OPS_MANAGER)
    headers = manager["headers"]
    _create_mismatch_exception(client, headers)
    listed = client.get(
        "/api/v1/exceptions",
        params={"status": "open", "category": "Price mismatch"},
        headers=headers,
    )
    assert listed.status_code == 200
    body = listed.json()
    assert body["total"] == 1
    item = body["items"][0]
    assert item["category"] == "Price mismatch"
    assert item["priority"] in {"P1", "P2", "P3", "P4"}

    search = client.get(
        "/api/v1/exceptions",
        params={"q": "TRD-2026-001"},
        headers=headers,
    ).json()
    assert search["total"] == 1

    missing = client.get(
        "/api/v1/exceptions/00000000-0000-0000-0000-000000000000",
        headers=headers,
    )
    assert missing.status_code == 404


def test_analytics_and_audit_filtering(auth_user, client: TestClient) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    headers = analyst["headers"]
    trade, exception = _create_mismatch_exception(client, headers)
    client.post(
        f"/api/v1/exceptions/{exception['id']}/approve",
        json={"note": "ok"},
        headers=manager["headers"],
    )
    client.post(
        f"/api/v1/exceptions/{exception['id']}/resolve",
        json={"resolution_note": "resolved"},
        headers=manager["headers"],
    )

    overview = client.get("/api/v1/analytics/overview", headers=headers)
    assert overview.status_code == 200
    overview_body = overview.json()
    assert overview_body["total_documents"] == 1
    assert overview_body["processed_documents"] == 1
    assert overview_body["total_internal_trades"] == 1
    assert overview_body["total_match_results"] == 1
    assert overview_body["resolved_exceptions"] == 1
    assert overview_body["pending_exceptions"] == 0
    assert overview_body["total_exposure_usd"] == "0.00"
    assert overview_body["average_resolution_hours"] is not None

    matching = client.get("/api/v1/analytics/matching", headers=headers).json()
    assert matching["total_matches"] == 1
    assert matching["by_category"]["Mismatch"] == 1
    assert matching["by_status"]["exception"] == 1
    assert matching["discrepancies_by_field"]["Price"] == 1

    exception_analytics = client.get(
        "/api/v1/analytics/exceptions", headers=headers
    ).json()
    assert exception_analytics["total_exceptions"] == 1
    assert exception_analytics["by_status"]["resolved"] == 1
    assert exception_analytics["by_category"]["Price mismatch"] == 1
    assert exception_analytics["open_exposure_usd"] == "0.00"
    assert exception_analytics["by_counterparty"] == []

    audit = client.get(
        "/api/v1/audit-logs",
        params={"event_type": "Approval granted", "page_size": 10},
        headers=headers,
    )
    assert audit.status_code == 200
    assert audit.json()["total"] == 1
    assert audit.json()["items"][0]["actor_id"] == manager["id"]
    assert trade["id"]


def test_confirmation_workflow(auth_user, client: TestClient) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    headers = analyst["headers"]
    trade = client.post("/api/v1/trades", json=trade_payload(), headers=headers).json()
    matched = _process_text(client, headers, confirmation_text(), "exact.txt")
    assert matched["match_results"][0]["category"] == "Exact Match"
    confirmations = client.get("/api/v1/confirmations", headers=headers).json()
    assert confirmations["total"] == 1
    confirmation = confirmations["items"][0]
    assert confirmation["trade_id"] == trade["id"]
    assert confirmation["status"] == "pending_approval"
    assert confirmation["history"]

    analyst_approve = client.post(
        f"/api/v1/confirmations/{confirmation['id']}/approve",
        json={"note": "not allowed"},
        headers=headers,
    )
    assert analyst_approve.status_code == 403

    approved = client.post(
        f"/api/v1/confirmations/{confirmation['id']}/approve",
        json={"note": "approved"},
        headers=manager["headers"],
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert approved.json()["approved_by_id"] == manager["id"]

    generate_before_approval = client.post(
        f"/api/v1/confirmations/{confirmation['id']}/generate",
        json={"note": "already approved"},
        headers=manager["headers"],
    )
    assert generate_before_approval.status_code == 200
    generated = generate_before_approval.json()
    assert generated["status"] == "generated"
    assert generated["confirmation_reference"].startswith("CONF-")
    assert trade["trade_reference"] in generated["content"]

    generate_again = client.post(
        f"/api/v1/confirmations/{confirmation['id']}/generate",
        json={"note": "second time"},
        headers=manager["headers"],
    )
    assert generate_again.status_code == 409

    detail = client.get(f"/api/v1/confirmations/{confirmation['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["trade"]["id"] == trade["id"]
    assert len(detail.json()["history"]) == 3


def test_joint_document_processing_skips_internal_matching_until_reconcile(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    headers = analyst["headers"]

    internal_upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "internal.txt",
                confirmation_text().encode(),
                "text/plain",
            )
        },
        data={"category": "Internal trade record"},
        headers=headers,
    )
    assert internal_upload.status_code == 201, internal_upload.text
    internal_response = client.post(
        f"/api/v1/documents/{internal_upload.json()['id']}/process",
        json={"skip_matching": True},
        headers=headers,
    )
    assert internal_response.status_code == 200, internal_response.text
    internal_body = internal_response.json()
    assert internal_body["extractions"]
    assert internal_body["match_results"] == []
    assert internal_body["exception_ids"] == []

    trade = client.post(
        "/api/v1/trades", json=trade_payload(), headers=headers
    ).json()

    external_upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "broker.txt",
                confirmation_text(Price="USD 175.00").encode(),
                "text/plain",
            )
        },
        headers=headers,
    )
    assert external_upload.status_code == 201, external_upload.text
    reconciled = client.post(
        f"/api/v1/documents/{external_upload.json()['id']}/process",
        json={"internal_trade_id": trade["id"]},
        headers=headers,
    )
    assert reconciled.status_code == 200, reconciled.text
    reconciled_body = reconciled.json()
    assert len(reconciled_body["match_results"]) == 1
    match = reconciled_body["match_results"][0]
    assert match["internal_trade_id"] == trade["id"]
    assert match["status"] == "exception"
    assert len(reconciled_body["exception_ids"]) == 1


def test_delete_trade_requires_confirmation_and_authorization_and_audits(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    viewer = auth_user(UserRole.VIEWER)
    headers = analyst["headers"]

    pending = client.post(
        "/api/v1/trades", json=trade_payload(), headers=headers
    ).json()

    viewer_delete = client.delete(
        f"/api/v1/trades/{pending['id']}",
        params={"confirm_reference": pending["trade_reference"]},
        headers=viewer["headers"],
    )
    assert viewer_delete.status_code == 403

    wrong_reference = client.delete(
        f"/api/v1/trades/{pending['id']}",
        params={"confirm_reference": "WRONG-REF"},
        headers=headers,
    )
    assert wrong_reference.status_code in {400, 422}

    deleted = client.delete(
        f"/api/v1/trades/{pending['id']}",
        params={
            "confirm_reference": pending["trade_reference"],
            "reason": "Duplicate ingestion",
        },
        headers=headers,
    )
    assert deleted.status_code == 204, deleted.text
    assert (
        client.get(f"/api/v1/trades/{pending['id']}", headers=headers).status_code
        == 404
    )

    audit = client.get(
        "/api/v1/audit-logs",
        params={"event_type": "Trade deleted", "page_size": 20},
        headers=headers,
    ).json()
    event = audit["items"][0]
    assert event["actor_id"] == analyst["id"]
    assert event["trade_reference"] == pending["trade_reference"]
    assert event["entity_type"] == "trade"
    assert event["entity_id"] == pending["id"]
    assert event["new_status"] == "deleted"
    assert event["metadata_json"]["deleted_trade_id"] == pending["id"]
    assert event["metadata_json"]["reason"] == "Duplicate ingestion"

    # Processed trades require manager/admin authorization and cascade cleanup.
    trade, exception = _create_mismatch_exception(client, headers)
    analyst_processed = client.delete(
        f"/api/v1/trades/{trade['id']}",
        params={"confirm_reference": trade["trade_reference"]},
        headers=headers,
    )
    assert analyst_processed.status_code == 403
    manager_processed = client.delete(
        f"/api/v1/trades/{trade['id']}",
        params={"confirm_reference": trade["trade_reference"]},
        headers=manager["headers"],
    )
    assert manager_processed.status_code == 204, manager_processed.text
    assert (
        client.get(f"/api/v1/trades/{trade['id']}", headers=headers).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/exceptions/{exception['id']}", headers=manager["headers"]
        ).status_code
        == 404
    )
    listed = client.get("/api/v1/exceptions", headers=manager["headers"]).json()
    assert listed["total"] == 0


def test_delete_processed_trade_removes_confirmation(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    headers = analyst["headers"]
    trade = client.post(
        "/api/v1/trades", json=trade_payload(), headers=headers
    ).json()
    matched = _process_text(client, headers, confirmation_text(), "exact.txt")
    assert matched["match_results"][0]["status"] == "matched"
    assert client.get("/api/v1/confirmations", headers=headers).json()["total"] == 1

    deleted = client.delete(
        f"/api/v1/trades/{trade['id']}",
        params={"confirm_reference": trade["trade_reference"]},
        headers=manager["headers"],
    )
    assert deleted.status_code == 204, deleted.text
    assert client.get("/api/v1/confirmations", headers=headers).json()["total"] == 0


def test_delete_document_cleans_links_resets_trade_and_audits(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    viewer = auth_user(UserRole.VIEWER)
    headers = analyst["headers"]

    trade = client.post("/api/v1/trades", json=trade_payload(), headers=headers).json()
    matched = _process_text(client, headers, confirmation_text(), "exact.txt")
    document_id = matched["document"]["id"]

    viewer_delete = client.delete(
        f"/api/v1/documents/{document_id}", headers=viewer["headers"]
    )
    assert viewer_delete.status_code == 403

    deleted = client.delete(f"/api/v1/documents/{document_id}", headers=headers)
    assert deleted.status_code == 204, deleted.text
    assert (
        client.get(f"/api/v1/documents/{document_id}", headers=headers).status_code
        == 404
    )
    assert client.get("/api/v1/confirmations", headers=headers).json()["total"] == 0

    trade_after = client.get(f"/api/v1/trades/{trade['id']}", headers=headers).json()
    assert trade_after["status"] == "pending"

    audit = client.get(
        "/api/v1/audit-logs",
        params={"event_type": "Document deleted", "page_size": 20},
        headers=headers,
    ).json()
    assert audit["total"] == 1
    assert audit["items"][0]["entity_id"] == document_id
    assert audit["items"][0]["new_status"] == "deleted"
