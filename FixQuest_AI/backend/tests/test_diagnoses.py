"""Diagnosis persistence, history, and feedback integration tests."""

from __future__ import annotations

from copy import deepcopy

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.ai.errors import AIProviderError
from app.ai.provider import DiagnosisProvider
from app.core.deps import get_db, get_diagnosis_provider
from app.main import app

BASE = "/api/v1/diagnoses"
APPLIANCES = "/api/v1/appliances"
EMAILS = iter(f"diag{i}@example.com" for i in range(1, 200))


def _advice(**overrides) -> dict:
    data = {
        "summary": "Example summary.",
        "possible_causes": [
            {"title": "Dirty filter", "explanation": "Restricted airflow.", "likelihood_label": "low"}
        ],
        "safe_checks": ["Check and clean the filter with the appliance off."],
        "urgency": "low",
        "safety_warnings": [],
        "recommended_next_steps": ["Contact a qualified technician if it persists."],
        "professional_help_recommended": False,
        "disclaimer": "Advisory only.",
    }
    data.update(overrides)
    return data


class FakeProvider(DiagnosisProvider):
    name = "fake"

    def __init__(self, response=None, error=None) -> None:
        self.response = response or _advice()
        self.error = error
        self.calls = 0

    async def generate(self, *, symptoms, category=None, appliance_context=None):
        self.calls += 1
        if self.error:
            raise self.error
        return self.response


@pytest.fixture()
def db():
    client = mongomock.MongoClient()
    database = client["fixquest_ai_test"]
    database["users"].create_index("email", unique=True, name="uniq_users_email")
    database["feedback"].create_index(
        [("owner_id", 1), ("diagnosis_id", 1)], unique=True, name="uniq_feedback"
    )
    return database


@pytest.fixture()
def provider() -> FakeProvider:
    return FakeProvider()


@pytest.fixture()
def client(db, provider):
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_diagnosis_provider] = lambda: provider
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _auth_headers(client: TestClient, email: str | None = None) -> dict[str, str]:
    email = email or next(EMAILS)
    password = "ExamplePass123"
    assert (
        client.post(
            "/api/v1/auth/register",
            json={"email": email, "password": password, "full_name": "Example User"},
        ).status_code
        == 201
    )
    login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _create_appliance(client: TestClient, headers: dict[str, str], **overrides) -> dict:
    payload = {
        "name": "Living Room AC",
        "category": "air_conditioner",
        "brand": "ExampleBrand",
        "model": "EX-1200",
        "location": "Living Room",
    }
    payload.update(overrides)
    response = client.post(APPLIANCES, json=payload, headers=headers)
    assert response.status_code == 201
    return response.json()


def _create_diagnosis(client: TestClient, headers: dict[str, str], **overrides):
    payload = {"symptoms": "The AC runs but does not cool the room."}
    payload.update(overrides)
    return client.post(BASE, json=payload, headers=headers)


def test_create_persists_full_record(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)

    response = _create_diagnosis(
        client, headers, appliance_id=appliance["id"], symptoms="AC runs but is not cooling."
    )
    assert response.status_code == 201
    body = response.json()
    assert body["appliance_id"] == appliance["id"]
    assert body["appliance_snapshot"] == {
        "name": "Living Room AC",
        "category": "air_conditioner",
        "brand": "ExampleBrand",
        "model": "EX-1200",
    }
    assert body["symptoms"] == "AC runs but is not cooling."
    assert body["input_summary"] == body["symptoms"]
    assert body["ai_response"]["summary"] == "Example summary."
    assert body["urgency"] == "low"
    assert body["ai_generated"] is True
    assert body["provider"] == "fake"
    assert body["model"] == "test-model"
    assert body["schema_version"] == "ai-advice-v1"
    assert body["prompt_version"] == "prompt-v1"
    assert body["status"] == "completed"
    assert body["created_at"].endswith("Z")
    assert "owner_id" not in body

    stored = db["diagnoses"].find_one({"_id": ObjectId(body["id"])})
    assert stored is not None
    assert stored["owner_id"]
    assert stored["ai_response"]["summary"] == "Example summary."


def test_history_list_detail_pagination_and_filters(client: TestClient, provider: FakeProvider) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)

    first = _create_diagnosis(client, headers, appliance_id=appliance["id"]).json()
    # Hazardous symptoms override the (still low) provider advice to emergency.
    second = _create_diagnosis(
        client, headers, appliance_id=appliance["id"], symptoms="There is smoke from the unit."
    ).json()
    assert second["urgency"] == "emergency"

    listing = client.get(BASE, headers=headers).json()
    assert listing["total"] == 2
    assert listing["total_pages"] == 1

    page = client.get(f"{BASE}?page=1&page_size=1", headers=headers).json()
    assert page["total"] == 2
    assert page["total_pages"] == 2
    assert len(page["items"]) == 1

    emergency = client.get(f"{BASE}?urgency=emergency", headers=headers).json()
    assert emergency["total"] == 1
    assert emergency["items"][0]["id"] == second["id"]

    by_appliance = client.get(f"{BASE}?appliance_id={appliance['id']}", headers=headers).json()
    assert by_appliance["total"] == 2

    detail = client.get(f"{BASE}/{first['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["id"] == first["id"]


def test_invalid_ids_and_foreign_appliance(client: TestClient) -> None:
    owner = _auth_headers(client)
    other = _auth_headers(client)
    foreign_appliance = _create_appliance(client, other)

    assert client.get(f"{BASE}/not-an-id", headers=owner).status_code == 404
    assert _create_diagnosis(client, owner, appliance_id="not-an-id").status_code == 404
    assert (
        _create_diagnosis(client, owner, appliance_id=foreign_appliance["id"]).status_code == 404
    )
    assert client.get(f"{BASE}?appliance_id=not-an-id", headers=owner).status_code == 422


def test_cross_user_history_and_feedback_denied(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    diagnosis = _create_diagnosis(client, owner).json()

    assert client.get(f"{BASE}/{diagnosis['id']}", headers=intruder).status_code == 404
    assert client.get(BASE, headers=intruder).json()["total"] == 0
    assert (
        client.post(
            f"{BASE}/{diagnosis['id']}/feedback",
            json={"helpful": True},
            headers=intruder,
        ).status_code
        == 404
    )


def test_feedback_is_separate_and_does_not_mutate_diagnosis(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    diagnosis = _create_diagnosis(client, headers).json()
    before = deepcopy(db["diagnoses"].find_one({"_id": ObjectId(diagnosis["id"])}))

    response = client.post(
        f"{BASE}/{diagnosis['id']}/feedback",
        json={"helpful": False, "corrected_category": "refrigerator", "note": "Different category."},
        headers=headers,
    )
    assert response.status_code == 201
    body = response.json()
    assert body["helpful"] is False
    assert body["corrected_category"] == "refrigerator"
    assert body["note"] == "Different category."

    feedback = db["feedback"].find_one({"_id": ObjectId(body["id"])})
    assert feedback is not None
    assert feedback["diagnosis_id"] == ObjectId(diagnosis["id"])

    after = db["diagnoses"].find_one({"_id": ObjectId(diagnosis["id"])})
    # Saved AI output and all diagnosis fields are unchanged (no retraining/mutation).
    assert after == before
    assert after["ai_response"] == before["ai_response"]
    assert after["provider"] == "fake"

    duplicate = client.post(
        f"{BASE}/{diagnosis['id']}/feedback", json={"helpful": True}, headers=headers
    )
    assert duplicate.status_code == 409


def test_feedback_validation(client: TestClient) -> None:
    headers = _auth_headers(client)
    diagnosis = _create_diagnosis(client, headers).json()
    url = f"{BASE}/{diagnosis['id']}/feedback"

    assert client.post(url, json={}, headers=headers).status_code == 422
    assert client.post(url, json={"helpful": "yes"}, headers=headers).status_code == 422
    assert (
        client.post(
            url, json={"helpful": True, "corrected_category": "rocket"}, headers=headers
        ).status_code
        == 422
    )
    assert (
        client.post(url, json={"helpful": True, "note": "x" * 1001}, headers=headers).status_code
        == 422
    )


def test_provider_failure_is_not_persisted(client: TestClient, provider: FakeProvider, db) -> None:
    headers = _auth_headers(client)
    provider.error = AIProviderError("down")

    response = _create_diagnosis(client, headers)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "AI_UNAVAILABLE"
    assert db["diagnoses"].count_documents({}) == 0


def test_hazardous_provider_failure_persists_safety_only(
    client: TestClient, provider: FakeProvider
) -> None:
    headers = _auth_headers(client)
    provider.error = AIProviderError("down")

    response = _create_diagnosis(client, headers, symptoms="There is smoke and sparks.")
    assert response.status_code == 201
    body = response.json()
    assert body["ai_generated"] is False
    assert body["provider"] == "safety_rules"
    assert body["model"] == "deterministic"
    assert body["urgency"] == "emergency"
    assert set(body["safety_flags"]) >= {"smoke", "sparks"}


def test_snapshot_survives_appliance_deletion(client: TestClient) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)
    diagnosis = _create_diagnosis(client, headers, appliance_id=appliance["id"]).json()

    assert client.delete(f"{APPLIANCES}/{appliance['id']}", headers=headers).status_code == 200

    reopened = client.get(f"{BASE}/{diagnosis['id']}", headers=headers)
    assert reopened.status_code == 200
    assert reopened.json()["appliance_snapshot"]["name"] == "Living Room AC"
    assert reopened.json()["ai_response"]["summary"] == "Example summary."


def test_diagnosis_validation(client: TestClient) -> None:
    headers = _auth_headers(client)
    assert _create_diagnosis(client, headers, symptoms="").status_code == 422
    assert _create_diagnosis(client, headers, symptoms="x" * 2001).status_code == 422
    response = client.post(
        BASE,
        json={"symptoms": "Not cooling", "provider": "hijack"},
        headers=headers,
    )
    assert response.status_code == 422
