from fastapi.testclient import TestClient

from app.models.enums import UserRole
from tests.helpers import trade_payload


def test_register_login_and_me(client: TestClient) -> None:
    register_response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Analyst@Example.com",
            "password": "strong-password",
            "full_name": "New Analyst",
            "role": "analyst",
        },
    )
    assert register_response.status_code == 201
    body = register_response.json()
    assert body["email"] == "analyst@example.com"
    assert body["role"] == "analyst"
    assert "hashed_password" not in body

    duplicate = client.post(
        "/api/v1/auth/register",
        json={
            "email": "analyst@example.com",
            "password": "strong-password",
            "full_name": "Duplicate",
            "role": "analyst",
        },
    )
    assert duplicate.status_code == 409

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "analyst@example.com", "password": "wrong-password"},
    )
    assert bad_login.status_code == 401

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "analyst@example.com", "password": "strong-password"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["full_name"] == "New Analyst"


def test_self_registration_cannot_escalate_role(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "admin-wannabe@example.com",
            "password": "strong-password",
            "full_name": "Wannabe",
            "role": "admin",
        },
    )
    assert response.status_code == 403


def test_authentication_is_required_for_protected_endpoints(
    client: TestClient,
) -> None:
    for path in (
        "/api/v1/auth/me",
        "/api/v1/trades",
        "/api/v1/documents",
        "/api/v1/exceptions",
        "/api/v1/analytics/overview",
        "/api/v1/audit-logs",
    ):
        assert client.get(path).status_code == 401

    invalid = client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer not-a-real-token"}
    )
    assert invalid.status_code == 401


def test_viewer_cannot_mutate(auth_user, client: TestClient) -> None:
    viewer = auth_user(UserRole.VIEWER)
    headers = viewer["headers"]

    create_trade = client.post("/api/v1/trades", json=trade_payload(), headers=headers)
    assert create_trade.status_code == 403

    upload = client.post(
        "/api/v1/documents/upload",
        files={"file": ("note.txt", b"hello", "text/plain")},
        headers=headers,
    )
    assert upload.status_code == 403

    listing = client.get("/api/v1/trades", headers=headers)
    assert listing.status_code == 200


def test_analyst_cannot_approve_exception(auth_user, client: TestClient) -> None:
    analyst = auth_user(UserRole.ANALYST)
    manager = auth_user(UserRole.OPS_MANAGER)
    headers = manager["headers"]

    client.post("/api/v1/trades", json=trade_payload(), headers=headers)
    upload = client.post(
        "/api/v1/documents/upload",
        files={
            "file": (
                "conf.txt",
                b"Trade Reference: TRD-2026-001\n"
                b"Instrument: Apple Inc. (AAPL) ISIN US0378331005\n"
                b"Counterparty: Goldman Sachs International\n"
                b"Quantity: 1000\n"
                b"Price: USD 120.00\n"
                b"Trade Date: 2026-12-18\n"
                b"Settlement Date: 2026-12-21\n"
                b"Transaction Type: Buy\n",
                "text/plain",
            )
        },
        headers=headers,
    )
    assert upload.status_code == 201
    processed = client.post(
        f"/api/v1/documents/{upload.json()['id']}/process", headers=headers
    )
    assert processed.status_code == 200
    exception_id = processed.json()["exception_ids"][0]

    analyst_approval = client.post(
        f"/api/v1/exceptions/{exception_id}/approve",
        json={"note": "should not be allowed"},
        headers=analyst["headers"],
    )
    assert analyst_approval.status_code == 403

    manager_approval = client.post(
        f"/api/v1/exceptions/{exception_id}/approve",
        json={"note": "approved"},
        headers=headers,
    )
    assert manager_approval.status_code == 200
    assert manager_approval.json()["approval_status"] == "approved"
