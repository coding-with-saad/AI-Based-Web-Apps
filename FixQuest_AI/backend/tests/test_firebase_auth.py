"""Firebase authentication integration tests using an in-memory fake SDK."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import mongomock
import pytest
from fastapi.testclient import TestClient

from app.core import deps as deps_module
from app.core.config import Settings, get_settings
from app.core.deps import get_db, require_admin
from app.core.errors import ApiError
from app.core.firebase import (
    FirebaseServiceError,
    FirebaseTokenError,
    FirebaseUserConflictError,
    get_firebase_auth_service,
)
from app.main import app
from app.services.auth_service import register_firebase_user
from app.repositories.auth_identities import AuthIdentityRepository
from app.repositories.users import UserRepository

BASE = "/api/v1/auth"


class FakeFirebase:
    def __init__(self) -> None:
        self.records: dict[str, SimpleNamespace] = {}
        self.tokens: dict[str, dict[str, Any]] = {}
        self._counter = 0
        self.service_down = False

    def _fail_if_down(self) -> None:
        if self.service_down:
            raise FirebaseServiceError("down")

    def create_user(
        self, *, email: str, password: str, display_name: str | None = None
    ) -> SimpleNamespace:
        self._fail_if_down()
        if self.get_user_by_email(email) is not None:
            raise FirebaseUserConflictError("exists")
        self._counter += 1
        uid = f"firebase-uid-{self._counter}"
        record = SimpleNamespace(uid=uid, email=email, display_name=display_name)
        self.records[uid] = record
        self.tokens[uid] = {"uid": uid, "email": email}
        return record

    def get_user_by_email(self, email: str) -> SimpleNamespace | None:
        self._fail_if_down()
        return next(
            (record for record in self.records.values() if record.email == email),
            None,
        )

    def update_user(self, uid: str, **fields: Any) -> SimpleNamespace:
        self._fail_if_down()
        record = self.records.get(uid)
        if record is None:
            raise FirebaseServiceError("missing")
        for key, value in fields.items():
            setattr(record, key, value)
        return record

    def delete_user(self, uid: str) -> None:
        self.records.pop(uid, None)

    def create_custom_token(self, uid: str) -> str:
        self._fail_if_down()
        return f"custom-{uid}"

    def verify_id_token(self, token: str) -> dict[str, Any]:
        self._fail_if_down()
        if token not in self.tokens.values() and not token.startswith("id-"):
            raise FirebaseTokenError("bad")
        if token.startswith("id-"):
            uid = token.removeprefix("id-")
            claims = self.tokens.get(uid)
            if claims is None:
                raise FirebaseTokenError("expired")
            return claims
        for claims in self.tokens.values():
            if claims == token:
                return claims
        raise FirebaseTokenError("bad")


@pytest.fixture()
def db():
    client = mongomock.MongoClient()
    database = client["fixquest_ai_test"]
    database["users"].create_index("email", unique=True, name="uniq_users_email")
    return database


@pytest.fixture()
def fake_firebase() -> FakeFirebase:
    return FakeFirebase()


@pytest.fixture()
def dual_settings(monkeypatch):
    settings = Settings(
        environment="test",
        secret_key="test-only-secret-key-0123456789abcdef",
        auth_mode="dual",
        firebase_project_id="demo-project",
        firebase_auth_emulator_host="127.0.0.1:9099",
    )
    monkeypatch.setattr(deps_module, "get_settings", lambda: settings)
    app.dependency_overrides[get_settings] = lambda: settings
    return settings


@pytest.fixture()
def client(db, fake_firebase, dual_settings):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_firebase_auth_service] = lambda: fake_firebase
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _register(client: TestClient, email: str = "fire@example.com"):
    return client.post(
        f"{BASE}/register",
        json={
            "email": email,
            "password": "ExamplePass123",
            "full_name": "Fire Base",
        },
    )


def _me(client: TestClient, token: str):
    return client.get(f"{BASE}/me", headers={"Authorization": f"Bearer {token}"})


def test_register_creates_profile_identity_and_no_hash(
    client: TestClient, db, fake_firebase
) -> None:
    response = _register(client)
    assert response.status_code == 201
    body = response.json()
    assert body["email"] == "fire@example.com"
    assert body["role"] == "user"
    assert body["is_demo"] is False
    assert "password_hash" not in body
    assert "ExamplePass123" not in response.text

    stored = db["users"].find_one({"email": "fire@example.com"})
    assert stored is not None
    # Dual mode keeps the legacy Argon2 fallback.
    assert stored["password_hash"].startswith("$argon2id$")

    identity = db["auth_identities"].find_one({"user_id": stored["_id"]})
    assert identity is not None
    assert identity["_id"] in fake_firebase.records


def test_login_returns_custom_token_and_firebase_token_authenticates(
    client: TestClient, fake_firebase
) -> None:
    _register(client)
    login = client.post(
        f"{BASE}/login",
        json={"email": "fire@example.com", "password": "ExamplePass123"},
    )
    assert login.status_code == 200
    body = login.json()
    assert body["access_token"]
    assert body["firebase_custom_token"].startswith("custom-")

    uid = body["firebase_custom_token"].removeprefix("custom-")
    me = _me(client, f"id-{uid}")
    assert me.status_code == 200
    assert me.json()["email"] == "fire@example.com"


def test_valid_token_without_identity_is_rejected(client: TestClient, fake_firebase) -> None:
    fake_firebase.tokens["orphan"] = {"uid": "orphan", "email": "orphan@example.com"}
    response = _me(client, "id-orphan")
    assert response.status_code == 401


def test_unknown_or_expired_token_is_rejected(client: TestClient) -> None:
    response = _me(client, "not-a-token")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_inactive_account_is_rejected(client: TestClient, db, fake_firebase) -> None:
    _register(client)
    uid = next(iter(fake_firebase.records))
    db["users"].update_one({}, {"$set": {"is_active": False}})
    assert _me(client, f"id-{uid}").status_code == 401


def test_firebase_service_outage_returns_503(client: TestClient, fake_firebase) -> None:
    _register(client)
    uid = next(iter(fake_firebase.records))
    fake_firebase.service_down = True
    response = _me(client, f"id-{uid}")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_demo_account_cannot_access_admin(db, fake_firebase) -> None:
    user = register_firebase_user(
        UserRepository(db),
        AuthIdentityRepository(db),
        fake_firebase,
        email="demo@example.com",
        password="ExamplePass123",
        full_name="Demo User",
        store_legacy_hash=False,
        is_demo=True,
    )
    assert user["role"] == "user"
    with pytest.raises(ApiError) as exc:
        require_admin({**user, "role": "admin"})
    assert exc.value.status_code == 403


def test_duplicate_registration_is_conflict(client: TestClient) -> None:
    assert _register(client).status_code == 201
    duplicate = _register(client, email="FIRE@example.com")
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFLICT"


def test_registration_rolls_back_firebase_user_on_profile_conflict(
    db, fake_firebase
) -> None:
    repo = UserRepository(db)
    repo.create_user(
        email="taken@example.com",
        password_hash="hash",
        full_name="Taken",
    )
    with pytest.raises(ApiError) as exc:
        register_firebase_user(
            repo,
            AuthIdentityRepository(db),
            fake_firebase,
            email="taken@example.com",
            password="ExamplePass123",
            full_name="Taken",
            store_legacy_hash=True,
        )
    assert exc.value.status_code == 409
    assert fake_firebase.records == {}


def test_firebase_only_mode_disables_password_login(
    client: TestClient, dual_settings
) -> None:
    firebase_only = dual_settings.model_copy(update={"auth_mode": "firebase"})
    app.dependency_overrides[get_settings] = lambda: firebase_only
    response = client.post(
        f"{BASE}/login",
        json={"email": "fire@example.com", "password": "ExamplePass123"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_register_requires_firebase_configuration(
    client: TestClient, db, fake_firebase, dual_settings
) -> None:
    unconfigured = dual_settings.model_copy(
        update={
            "firebase_project_id": "",
            "firebase_credentials_json": "",
            "firebase_credentials_path": "",
            "firebase_auth_emulator_host": "",
        }
    )
    app.dependency_overrides[get_settings] = lambda: unconfigured
    response = _register(client)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"


def test_firebase_mode_password_change_is_client_side(
    client: TestClient, dual_settings, fake_firebase
) -> None:
    _register(client)
    uid = next(iter(fake_firebase.records))
    firebase_only = dual_settings.model_copy(update={"auth_mode": "firebase"})
    app.dependency_overrides[get_settings] = lambda: firebase_only

    response = client.patch(
        f"{BASE}/me",
        json={
            "current_password": "ExamplePass123",
            "new_password": "NewPass456",
        },
        headers={"Authorization": f"Bearer id-{uid}"},
    )
    assert response.status_code == 400
