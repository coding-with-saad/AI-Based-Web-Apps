"""Authentication API integration tests against an isolated in-memory DB."""

from __future__ import annotations

from datetime import timedelta

import jwt
import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError

from app.core.config import get_settings
from app.core.deps import get_db, require_admin
from app.core.errors import ApiError
from app.core.security import create_access_token, hash_password
from app.core.time import utcnow
from app.main import app
from app.services.auth_service import register_user


@pytest.fixture()
def db():
    client = mongomock.MongoClient()
    database = client["fixquest_ai_test"]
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


def _register(
    client: TestClient,
    email: str = "user@example.com",
    password: str = "ExamplePass123",
    full_name: str = "Example User",
):
    return client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
    )


def _login(client: TestClient, email: str = "user@example.com", password: str = "ExamplePass123"):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def _auth_header(response) -> dict[str, str]:
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_register_returns_public_fields_without_hash(client: TestClient) -> None:
    response = _register(client)
    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "user@example.com"
    assert body["role"] == "user"
    assert body["is_active"] is True
    assert "id" in body
    assert "password_hash" not in response.text
    assert "$argon2" not in response.text


def test_register_normalizes_email_and_blocks_case_duplicate(client: TestClient) -> None:
    assert _register(client, email="User@Example.com").status_code == 201
    duplicate = _register(client, email="user@example.com")
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFLICT"


def test_registration_cannot_set_role(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "sneaky@example.com",
            "password": "ExamplePass123",
            "full_name": "Sneaky User",
            "role": "admin",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_weak_password_rejected(client: TestClient) -> None:
    response = _register(client, password="short")
    assert response.status_code == 422


def test_login_and_me_flow(client: TestClient) -> None:
    _register(client)
    login = _login(client, email="USER@EXAMPLE.COM")
    assert login.status_code == 200
    token_body = login.json()
    assert token_body["token_type"] == "bearer"
    assert token_body["expires_in"] > 0

    me = client.get("/api/v1/auth/me", headers=_auth_header(login))
    assert me.status_code == 200
    assert me.json()["email"] == "user@example.com"
    assert "password_hash" not in me.text


def test_bad_credentials(client: TestClient) -> None:
    _register(client)
    wrong = _login(client, password="WrongPass123")
    assert wrong.status_code == 401
    assert wrong.json()["error"]["code"] == "UNAUTHORIZED"

    unknown = _login(client, email="nobody@example.com")
    assert unknown.status_code == 401


def test_me_requires_valid_token(client: TestClient) -> None:
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_expired_token_rejected(client: TestClient) -> None:
    settings = get_settings()
    now = utcnow()
    token = jwt.encode(
        {
            "sub": str(ObjectId()),
            "role": "user",
            "type": "access",
            "iat": now - timedelta(minutes=10),
            "exp": now - timedelta(minutes=1),
        },
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )
    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401


def test_token_for_missing_user_rejected(client: TestClient) -> None:
    token, _ = create_access_token(str(ObjectId()), "user")
    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401


def test_disabled_user_token_rejected(client: TestClient, db) -> None:
    body = _register(client).json()
    db["users"].update_one({"_id": ObjectId(body["id"])}, {"$set": {"is_active": False}})
    login = _login(client)
    assert login.status_code == 401


def test_token_role_claim_does_not_override_db_role(client: TestClient) -> None:
    body = _register(client).json()
    forged = create_access_token(body["id"], "admin")[0]
    response = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"})
    assert response.status_code == 200
    assert response.json()["role"] == "user"


def test_profile_update_full_name_and_role_immutable(client: TestClient) -> None:
    _register(client)
    login = _login(client)
    headers = _auth_header(login)

    update = client.patch("/api/v1/auth/me", json={"full_name": "Updated Name"}, headers=headers)
    assert update.status_code == 200
    assert update.json()["full_name"] == "Updated Name"
    assert update.json()["role"] == "user"

    escalate = client.patch("/api/v1/auth/me", json={"role": "admin"}, headers=headers)
    assert escalate.status_code == 422


def test_profile_password_change_requires_current_and_rotates(client: TestClient) -> None:
    _register(client)
    headers = _auth_header(_login(client))

    wrong = client.patch(
        "/api/v1/auth/me",
        json={"current_password": "WrongPass123", "new_password": "NewPass456"},
        headers=headers,
    )
    assert wrong.status_code == 400

    changed = client.patch(
        "/api/v1/auth/me",
        json={"current_password": "ExamplePass123", "new_password": "NewPass456"},
        headers=headers,
    )
    assert changed.status_code == 200

    assert _login(client, password="ExamplePass123").status_code == 401
    assert _login(client, password="NewPass456").status_code == 200


def test_empty_profile_update_rejected(client: TestClient) -> None:
    _register(client)
    headers = _auth_header(_login(client))
    assert client.patch("/api/v1/auth/me", json={}, headers=headers).status_code == 422


def test_require_admin_checks_db_role() -> None:
    with pytest.raises(ApiError) as exc:
        require_admin({"role": "user"})
    assert exc.value.status_code == 403
    assert require_admin({"role": "admin"})["role"] == "admin"


def test_register_service_handles_duplicate_key_race(monkeypatch) -> None:
    class RaceRepo:
        def get_by_email(self, email):
            return None  # pre-check misses the race

        def create_user(self, **kwargs):
            raise DuplicateKeyError("race")

    with pytest.raises(ApiError) as exc:
        register_user(
            RaceRepo(),  # type: ignore[arg-type]
            email="race@example.com",
            password="ExamplePass123",
            full_name="Race User",
        )
    assert exc.value.status_code == 409
    assert exc.value.code == "CONFLICT"


def test_stored_password_is_hashed(client: TestClient, db) -> None:
    _register(client)
    stored = db["users"].find_one({"email": "user@example.com"})
    assert stored is not None
    assert stored["password_hash"].startswith("$argon2id$")
    assert stored["password_hash"] != "ExamplePass123"
