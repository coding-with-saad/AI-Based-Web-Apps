"""Phase 8: security, validation, isolation, and failure-path regression tests."""

from __future__ import annotations

import json
import re
from datetime import date, timedelta
from pathlib import Path

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.config import Settings, assert_secure_production_settings
from app.core.deps import get_appliance_repository, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.repositories.users import UserRepository

REPO_ROOT = Path(__file__).resolve().parents[2]
EMAILS = iter(f"phase8user{i}@example.com" for i in range(1, 300))


@pytest.fixture()
def db():
    database = mongomock.MongoClient()["fixquest_ai_test"]
    database["users"].create_index("email", unique=True, name="uniq_users_email")
    return database


@pytest.fixture()
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _register(client: TestClient, email: str | None = None) -> dict:
    email = email or next(EMAILS)
    password = "ExamplePass123"
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Phase Eight"},
    )
    assert response.status_code == 201, response.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200, login.text
    return {
        "body": response.json(),
        "email": email,
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _promote(db, user_id: str, *, is_demo: bool = False) -> None:
    db["users"].update_one(
        {"_id": ObjectId(user_id)},
        {"$set": {"role": "admin", "is_demo": is_demo}},
    )


# ---------------------------------------------------------------------------
# Error envelope, headers, malformed requests
# ---------------------------------------------------------------------------


def test_error_responses_keep_security_headers_and_request_id(client: TestClient) -> None:
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"
    headers = response.headers
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["X-Frame-Options"] == "DENY"
    assert headers["Referrer-Policy"] == "no-referrer"
    assert headers["Cache-Control"] == "no-store"
    assert headers["Content-Security-Policy"] == "frame-ancestors 'none'"
    request_id = headers["X-Request-ID"]
    assert request_id
    assert response.json()["request_id"] == request_id


def test_malformed_json_is_rejected_without_echoing_body(client: TestClient) -> None:
    raw = '{"email": "user@example.com", "password": "super-secret-value"'
    response = client.post(
        "/api/v1/auth/login",
        content=raw,
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert "super-secret-value" not in response.text


def test_method_not_allowed_uses_safe_envelope(client: TestClient) -> None:
    response = client.delete("/api/v1/health")
    assert response.status_code == 405
    assert response.json()["error"]["code"] == "METHOD_NOT_ALLOWED"
    assert response.headers["X-Content-Type-Options"] == "nosniff"


def test_malformed_query_values_return_validation_errors(client: TestClient) -> None:
    headers = _register(client)["headers"]
    for query in ("page=0", "page=-1", "page=abc", "page_size=0", "page_size=101"):
        response = client.get(f"/api/v1/appliances?{query}", headers=headers)
        assert response.status_code == 422, query
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_database_failure_returns_safe_500_without_leaking_details(db) -> None:
    class FailingRepository:
        def list_by_owner(self, *args, **kwargs):
            raise RuntimeError(
                "mongodb://admin:super-secret@db.internal.example/fixquest"
            )

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_appliance_repository] = lambda: FailingRepository()
    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            headers = _register(client)["headers"]
            response = client.get("/api/v1/appliances", headers=headers)
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "super-secret" not in response.text
    assert "db.internal.example" not in response.text
    assert "RuntimeError" not in response.text


# ---------------------------------------------------------------------------
# Authentication / authorization
# ---------------------------------------------------------------------------


def test_non_bearer_and_malformed_tokens_are_rejected(client: TestClient) -> None:
    for value in ("Basic dXNlcjpwYXNz", "Bearer not-a-token", "Bearer a.b.c"):
        response = client.get(
            "/api/v1/auth/me", headers={"Authorization": value}
        )
        assert response.status_code == 401, value
        assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_forged_admin_role_claim_cannot_access_admin_routes(
    client: TestClient, db
) -> None:
    account = _register(client)
    forged = create_access_token(account["body"]["id"], "admin")[0]
    response = client.get(
        "/api/v1/admin/stats", headers={"Authorization": f"Bearer {forged}"}
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_disabled_admin_token_is_rejected(client: TestClient, db) -> None:
    account = _register(client)
    _promote(db, account["body"]["id"])
    assert client.get("/api/v1/admin/stats", headers=account["headers"]).status_code == 200

    db["users"].update_one(
        {"_id": ObjectId(account["body"]["id"])}, {"$set": {"is_active": False}}
    )
    assert client.get("/api/v1/admin/stats", headers=account["headers"]).status_code == 401


def test_demo_account_cannot_be_promoted_by_admin(client: TestClient, db) -> None:
    admin = _register(client)
    _promote(db, admin["body"]["id"])
    demo = UserRepository(db).create_user(
        email="demo-phase8@example.com",
        password_hash=hash_password("ExamplePass123"),
        full_name="Demo User",
        is_demo=True,
    )
    response = client.patch(
        f"/api/v1/admin/users/{demo['_id']}",
        json={"role": "admin"},
        headers=admin["headers"],
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "CONFLICT"
    stored = db["users"].find_one({"_id": demo["_id"]})
    assert stored["role"] == "user"


def test_demo_account_with_tampered_admin_role_is_still_denied_admin(
    client: TestClient, db
) -> None:
    demo = UserRepository(db).create_user(
        email="demo-tampered@example.com",
        password_hash=hash_password("ExamplePass123"),
        full_name="Demo User",
        role="admin",
        is_demo=True,
    )
    login = client.post(
        "/api/v1/auth/login",
        json={"email": demo["email"], "password": "ExamplePass123"},
    )
    assert login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    response = client.get("/api/v1/admin/stats", headers=headers)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


# ---------------------------------------------------------------------------
# Ownership isolation and input handling
# ---------------------------------------------------------------------------


def test_cross_owner_reads_and_writes_are_indistinguishable_from_missing(
    client: TestClient,
) -> None:
    owner = _register(client)
    other = _register(client)
    owner_headers = owner["headers"]
    other_headers = other["headers"]

    appliance = client.post(
        "/api/v1/appliances",
        json={"name": "Owner AC", "category": "air_conditioner"},
        headers=owner_headers,
    )
    assert appliance.status_code == 201
    appliance_id = appliance.json()["id"]

    today = date.today()
    maintenance = client.post(
        "/api/v1/maintenance",
        json={
            "title": "Owner task",
            "due_date": (today + timedelta(days=2)).isoformat(),
            "appliance_id": appliance_id,
        },
        headers=owner_headers,
    )
    assert maintenance.status_code == 201
    maintenance_id = maintenance.json()["id"]

    warranty = client.post(
        "/api/v1/warranties",
        json={
            "provider_name": "Owner Warranty Co",
            "starts_on": (today - timedelta(days=1)).isoformat(),
            "expires_on": (today + timedelta(days=30)).isoformat(),
            "appliance_id": appliance_id,
        },
        headers=owner_headers,
    )
    assert warranty.status_code == 201
    warranty_id = warranty.json()["id"]

    attempts = [
        ("GET", f"/api/v1/appliances/{appliance_id}", None),
        ("PUT", f"/api/v1/appliances/{appliance_id}", {"name": "Hijacked"}),
        ("DELETE", f"/api/v1/appliances/{appliance_id}", None),
        ("GET", f"/api/v1/maintenance/{maintenance_id}", None),
        ("PUT", f"/api/v1/maintenance/{maintenance_id}", {"title": "Hijacked"}),
        ("POST", f"/api/v1/maintenance/{maintenance_id}/complete", None),
        ("DELETE", f"/api/v1/maintenance/{maintenance_id}", None),
        ("GET", f"/api/v1/warranties/{warranty_id}", None),
        ("PUT", f"/api/v1/warranties/{warranty_id}", {"provider_name": "Hijacked"}),
        ("DELETE", f"/api/v1/warranties/{warranty_id}", None),
        ("POST", f"/api/v1/warranties/{warranty_id}/archive", None),
    ]
    for method, path, payload in attempts:
        response = client.request(
            method, path, json=payload, headers=other_headers
        )
        assert response.status_code in {404, 405}, (method, path, response.status_code)

    # The owner's records are unchanged and still visible to the owner.
    assert client.get("/api/v1/appliances", headers=owner_headers).json()["total"] == 1
    assert client.get("/api/v1/maintenance", headers=owner_headers).json()["total"] == 1
    assert client.get("/api/v1/warranties", headers=owner_headers).json()["total"] == 1
    assert client.get("/api/v1/appliances", headers=other_headers).json()["total"] == 0
    assert client.get("/api/v1/maintenance", headers=other_headers).json()["total"] == 0
    assert client.get("/api/v1/warranties", headers=other_headers).json()["total"] == 0


def test_other_user_cannot_link_records_to_foreign_appliance(client: TestClient) -> None:
    owner = _register(client)
    other = _register(client)
    appliance = client.post(
        "/api/v1/appliances",
        json={"name": "Owner AC", "category": "air_conditioner"},
        headers=owner["headers"],
    )
    assert appliance.status_code == 201
    appliance_id = appliance.json()["id"]
    today = date.today()

    maintenance = client.post(
        "/api/v1/maintenance",
        json={
            "title": "Foreign link",
            "due_date": (today + timedelta(days=1)).isoformat(),
            "appliance_id": appliance_id,
        },
        headers=other["headers"],
    )
    assert maintenance.status_code == 404

    warranty = client.post(
        "/api/v1/warranties",
        json={
            "provider_name": "Foreign Warranty",
            "starts_on": (today - timedelta(days=1)).isoformat(),
            "expires_on": (today + timedelta(days=10)).isoformat(),
            "appliance_id": appliance_id,
        },
        headers=other["headers"],
    )
    assert warranty.status_code == 404


def test_search_treats_regex_metacharacters_as_literal_text(client: TestClient) -> None:
    headers = _register(client)["headers"]
    for name in ("AC (Special) + [unit]", "Fridge * star"):
        response = client.post(
            "/api/v1/appliances",
            json={"name": name, "category": "air_conditioner"},
            headers=headers,
        )
        assert response.status_code == 201

    # Regex wildcards must not match every record; metacharacters match literally.
    assert client.get("/api/v1/appliances?search=.*", headers=headers).json()["total"] == 0
    bracket = client.get("/api/v1/appliances?search=[", headers=headers).json()
    assert bracket["total"] == 1
    assert bracket["items"][0]["name"] == "AC (Special) + [unit]"
    paren = client.get("/api/v1/appliances?search=(", headers=headers).json()
    assert paren["total"] == 1
    assert paren["items"][0]["name"] == "AC (Special) + [unit]"

    literal = client.get("/api/v1/appliances?search=(special)", headers=headers).json()
    assert literal["total"] == 1
    assert literal["items"][0]["name"] == "AC (Special) + [unit]"


# ---------------------------------------------------------------------------
# Configuration and local Firebase/Firestore config checks (no deployment)
# ---------------------------------------------------------------------------


def test_invalid_data_backend_is_rejected() -> None:
    with pytest.raises(RuntimeError, match="DATA_BACKEND"):
        assert_secure_production_settings(Settings(data_backend="sqlite"))


def _production_settings(**overrides) -> Settings:
    values = {
        "environment": "production",
        "secret_key": "a-strong-production-secret-value-0123456789",
        "frontend_url": "https://fixquest.example.com",
    }
    values.update(overrides)
    return Settings(**values)


def test_production_firestore_requires_project_credentials_and_no_emulator() -> None:
    with pytest.raises(RuntimeError, match="FIREBASE_PROJECT_ID"):
        assert_secure_production_settings(
            _production_settings(data_backend="firestore")
        )
    with pytest.raises(RuntimeError, match="credentials"):
        assert_secure_production_settings(
            _production_settings(
                data_backend="firestore", firebase_project_id="demo-project"
            )
        )
    with pytest.raises(RuntimeError, match="EMULATOR"):
        assert_secure_production_settings(
            _production_settings(
                data_backend="firestore",
                firebase_project_id="demo-project",
                firebase_credentials_json='{"project_id": "demo-project"}',
                firestore_emulator_host="127.0.0.1:8080",
            )
        )


def test_firestore_rules_deny_all_client_access() -> None:
    rules = (REPO_ROOT / "firestore.rules").read_text(encoding="utf-8")
    active = [
        line.strip()
        for line in rules.splitlines()
        if line.strip() and not line.strip().startswith("//")
    ]
    allow_lines = [line for line in active if line.startswith("allow ")]
    assert allow_lines, "rules file must explicitly define access"
    for line in allow_lines:
        assert re.fullmatch(r"allow\s+read\s*,\s*write\s*:\s*if\s+false\s*;", line), line
    assert not re.search(r"if\s+(?:true\b|request\b)", rules)
    assert "match /{document=**}" in rules


def test_firebase_config_paths_exist_and_are_consistent() -> None:
    config = json.loads((REPO_ROOT / "firebase.json").read_text(encoding="utf-8"))
    firestore = config["firestore"]
    assert firestore["rules"] == "firestore.rules"
    assert firestore["indexes"] == "firestore.indexes.json"
    for key in ("rules", "indexes"):
        assert (REPO_ROOT / firestore[key]).is_file()


def test_env_examples_contain_no_real_looking_secrets() -> None:
    for relative in ("backend/.env.example", "frontend/.env.example"):
        text = (REPO_ROOT / relative).read_text(encoding="utf-8")
        assert "BEGIN PRIVATE KEY" not in text
        assert not re.search(r"sk-[A-Za-z0-9]{20,}", text)
        assert "replace_with_" in text or "your_" in text or "=" in text
    frontend_env = (REPO_ROOT / "frontend/.env.example").read_text(encoding="utf-8")
    assert "VITE_AUTH_MODE=legacy" in frontend_env
