from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.models.enums import UserRole
from app.services import llm_explanation_service
from tests.test_workflows import _create_mismatch_exception


def test_explanation_falls_back_when_gemini_key_missing(
    auth_user, client: TestClient
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    headers = analyst["headers"]
    _, exception = _create_mismatch_exception(client, headers)

    response = client.post(
        f"/api/v1/exceptions/{exception['id']}/explanation", headers=headers
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "deterministic_fallback"
    assert body["model"] is None
    assert "Gemini API key is not configured" in body["error"]
    assert "Price" in body["headline"]
    assert any(item["field"] == "Price" for item in body["discrepancy_explanations"])
    assert body["recommended_next_steps"]
    assert "does not alter any trade" in body["confidence_note"].lower()

    detail = client.get(f"/api/v1/exceptions/{exception['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["explanation"]["source"] == "deterministic_fallback"
    assert detail.json()["explanation_generated_at"] is not None

    audit = client.get(
        "/api/v1/audit-logs",
        params={"event_type": "Explanation generated", "page_size": 10},
        headers=headers,
    ).json()
    assert audit["total"] == 1
    assert audit["items"][0]["metadata_json"]["source"] == "deterministic_fallback"


def test_explanation_uses_gemini_with_grounded_context(
    auth_user, client: TestClient, monkeypatch
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    admin = auth_user(UserRole.ADMIN)
    headers = analyst["headers"]
    _, exception = _create_mismatch_exception(client, headers)

    captured: dict = {}

    def fake_call(settings, context):
        captured["settings"] = settings
        captured["context"] = context
        return {
            "headline": "Price differs from broker confirmation",
            "summary": "Internal price 100.00 vs extracted 175.00.",
            "discrepancy_explanations": [
                {
                    "field": "Price",
                    "explanation": "Internal 100.00 differs from extracted 175.00.",
                }
            ],
            "recommended_next_steps": [
                "Verify the executed price with the broker.",
                "Obtain approval before any correction.",
            ],
            "confidence_note": "Grounded in deterministic match fields.",
        }

    monkeypatch.setattr(
        llm_explanation_service,
        "get_settings",
        lambda: SimpleNamespace(
            gemini_api_key="test-gemini-key",
            gemini_model="gemini-test-model",
            gemini_timeout_seconds=3.0,
        ),
    )
    monkeypatch.setattr(llm_explanation_service, "_call_gemini", fake_call)

    forbidden = client.post(
        f"/api/v1/exceptions/{exception['id']}/explanation",
        headers=auth_user(UserRole.VIEWER)["headers"],
    )
    assert forbidden.status_code == 403

    response = client.post(
        f"/api/v1/exceptions/{exception['id']}/explanation", headers=headers
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "gemini"
    assert body["model"] == "gemini-test-model"
    assert body["headline"] == "Price differs from broker confirmation"
    assert body["discrepancy_explanations"][0]["field"] == "Price"

    assert captured["settings"].gemini_model == "gemini-test-model"
    context = captured["context"]
    assert context["exception"]["category"] == "Price mismatch"
    assert context["match_result"]["discrepancies"]
    assert context["internal_trade"]["price"] == "100.00000000"
    assert context["extracted_record"]["price"] == "175.00000000"
    assert "test-gemini-key" not in str(context)

    stored = client.get(f"/api/v1/exceptions/{exception['id']}", headers=headers).json()
    assert stored["explanation"]["source"] == "gemini"
    assert stored["explanation"]["model"] == "gemini-test-model"

    audit = client.get(
        "/api/v1/audit-logs",
        params={"event_type": "Explanation generated", "page_size": 10},
        headers=admin["headers"],
    ).json()
    assert audit["total"] == 1
    assert audit["items"][0]["metadata_json"]["source"] == "gemini"


def test_explanation_falls_back_on_provider_failure_or_invalid_payload(
    auth_user, client: TestClient, monkeypatch
) -> None:
    analyst = auth_user(UserRole.ANALYST)
    headers = analyst["headers"]
    _, exception = _create_mismatch_exception(client, headers)
    monkeypatch.setattr(
        llm_explanation_service,
        "get_settings",
        lambda: SimpleNamespace(
            gemini_api_key="test-gemini-key",
            gemini_model="gemini-test-model",
            gemini_timeout_seconds=3.0,
        ),
    )

    def failing_call(settings, context):
        raise TimeoutError("provider timed out")

    monkeypatch.setattr(llm_explanation_service, "_call_gemini", failing_call)
    failed = client.post(
        f"/api/v1/exceptions/{exception['id']}/explanation", headers=headers
    )
    assert failed.status_code == 200
    assert failed.json()["source"] == "deterministic_fallback"
    assert "TimeoutError" in failed.json()["error"]

    monkeypatch.setattr(
        llm_explanation_service,
        "_call_gemini",
        lambda settings, context: {"headline": "missing required fields"},
    )
    invalid = client.post(
        f"/api/v1/exceptions/{exception['id']}/explanation", headers=headers
    )
    assert invalid.status_code == 200
    assert invalid.json()["source"] == "deterministic_fallback"
    assert "deterministic fallback" in invalid.json()["error"]
