def test_users_endpoint_requires_auth_and_lists_users(client, auth_user, create_user):
    viewer = create_user("viewer", full_name="Zoe Viewer")
    analyst = create_user("analyst", full_name="Alex Analyst")

    assert client.get("/api/v1/auth/users").status_code == 401

    user = auth_user("analyst")
    response = client.get("/api/v1/auth/users", headers=user["headers"])
    assert response.status_code == 200, response.text
    users = response.json()
    ids = {item["id"] for item in users}
    assert viewer["id"] in ids
    assert analyst["id"] in ids
    assert [item["full_name"] for item in users] == sorted(
        item["full_name"] for item in users
    )

    filtered = client.get(
        "/api/v1/auth/users?role=viewer", headers=user["headers"]
    )
    assert filtered.status_code == 200, filtered.text
    assert {item["role"] for item in filtered.json()} == {"viewer"}


def test_settings_endpoint_returns_server_config(client, auth_user):
    user = auth_user("viewer")
    response = client.get("/api/v1/settings", headers=user["headers"])
    assert response.status_code == 200, response.text
    payload = response.json()
    assert set(payload) == {
        "matching_tolerances",
        "risk_thresholds",
        "require_dual_approval",
        "max_upload_size_mb",
        "fx_rates",
        "matching_engine_version",
    }
    assert set(payload["matching_tolerances"]) == {
        "price_pct",
        "quantity_units",
        "settlement_days",
        "trade_date_days",
    }
    assert isinstance(payload["require_dual_approval"], bool)
    assert payload["max_upload_size_mb"] > 0
