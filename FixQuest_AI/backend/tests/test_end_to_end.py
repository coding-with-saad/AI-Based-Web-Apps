"""End-to-end API journeys on the Firestore backend (in-memory fake).

These tests exercise the real FastAPI routes, services, schemas, ownership
checks, and retention logic. Firebase/Google are replaced by fakes, so this is
not a live-cloud test; it is the closest end-to-end run available in CI.
"""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.ai.provider import DiagnosisProvider
from app.core.deps import get_data_backend, get_db, get_diagnosis_provider
from app.main import app
from fakes.firestore import FakeFirestoreBackend

EMAILS = iter(f"e2e{i}@example.com" for i in range(1, 500))
PASSWORD = "ExamplePass123"


class _FakeProvider(DiagnosisProvider):
    name = "fake"

    async def generate(self, *, symptoms, category=None, appliance_context=None):
        return {
            "summary": "Restricted airflow is a likely contributor.",
            "possible_causes": [
                {
                    "title": "Dirty filter",
                    "explanation": "A clogged filter reduces cooling and airflow.",
                    "likelihood_label": "medium",
                }
            ],
            "safe_checks": ["Clean the filter with the appliance powered off."],
            "urgency": "low",
            "safety_warnings": ["Do not open electrical panels."],
            "recommended_next_steps": ["Contact a technician if it persists."],
            "professional_help_recommended": False,
            "disclaimer": "Advisory only, not a confirmed diagnosis.",
        }


@pytest.fixture()
def backend() -> FakeFirestoreBackend:
    return FakeFirestoreBackend()


@pytest.fixture()
def client(backend):
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_data_backend] = lambda: backend
    app.dependency_overrides[get_diagnosis_provider] = lambda: _FakeProvider()
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _account(client: TestClient) -> dict:
    email = next(EMAILS)
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": PASSWORD, "full_name": "E2E User"},
    )
    assert registered.status_code == 201, registered.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert login.status_code == 200, login.text
    return {
        "id": registered.json()["id"],
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _appliance(client: TestClient, headers: dict, name: str = "Living Room AC") -> dict:
    response = client.post(
        "/api/v1/appliances",
        json={
            "name": name,
            "category": "air_conditioner",
            "brand": "ExampleBrand",
            "model": "EX-1200",
            "purchase_date": "2025-06-15",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _warranty_payload(appliance_id: str) -> dict:
    today = date.today()
    return {
        "appliance_id": appliance_id,
        "provider_name": "Example Warranty Co",
        "starts_on": (today - timedelta(days=10)).isoformat(),
        "expires_on": (today + timedelta(days=10)).isoformat(),
    }


def test_complete_user_journey(client) -> None:
    owner = _account(client)

    # Profile
    me = client.get("/api/v1/auth/me", headers=owner["headers"])
    assert me.status_code == 200
    assert me.json()["email"].startswith("e2e")

    # Appliances: create, read, list, search, edit, archive
    appliance = _appliance(client, owner["headers"])
    appliance_id = appliance["id"]
    assert (
        client.get(f"/api/v1/appliances/{appliance_id}", headers=owner["headers"])
        .json()["name"]
        == "Living Room AC"
    )
    assert (
        client.get("/api/v1/appliances?search=living", headers=owner["headers"])
        .json()["total"]
        == 1
    )
    edited = client.put(
        f"/api/v1/appliances/{appliance_id}",
        json={"name": "Bedroom AC"},
        headers=owner["headers"],
    )
    assert edited.status_code == 200
    assert edited.json()["name"] == "Bedroom AC"
    archived = client.delete(
        f"/api/v1/appliances/{appliance_id}", headers=owner["headers"]
    )
    assert archived.status_code == 200
    assert archived.json()["status"] == "retired"

    # Diagnosis + feedback
    diagnosis = client.post(
        "/api/v1/diagnoses",
        json={
            "appliance_id": appliance_id,
            "category": "air_conditioner",
            "symptoms": "AC runs but does not cool the room.",
        },
        headers=owner["headers"],
    )
    assert diagnosis.status_code == 201, diagnosis.text
    body = diagnosis.json()
    assert body["ai_response"]["possible_causes"][0]["title"] == "Dirty filter"
    assert body["safety_screened"] is True
    assert body["ai_generated"] is True
    feedback = client.post(
        f"/api/v1/diagnoses/{body['id']}/feedback",
        json={"helpful": True},
        headers=owner["headers"],
    )
    assert feedback.status_code == 201
    duplicate = client.post(
        f"/api/v1/diagnoses/{body['id']}/feedback",
        json={"helpful": False},
        headers=owner["headers"],
    )
    assert duplicate.status_code == 409

    # AI conversation: create, exchange, history, delete
    conversation = client.post(
        "/api/v1/conversations",
        json={"title": "AC troubleshooting", "category": "air_conditioner"},
        headers=owner["headers"],
    )
    assert conversation.status_code == 201, conversation.text
    conversation_id = conversation.json()["id"]
    exchange = client.post(
        f"/api/v1/conversations/{conversation_id}/exchange",
        json={"content": "It blows warm air."},
        headers=owner["headers"],
    )
    assert exchange.status_code == 201, exchange.text
    assert exchange.json()["assistant_message"]["urgency"] == "low"
    detail = client.get(
        f"/api/v1/conversations/{conversation_id}", headers=owner["headers"]
    ).json()
    assert detail["message_count"] == 2
    listing = client.get("/api/v1/conversations", headers=owner["headers"]).json()
    assert listing["total"] == 1
    assert listing["retention_limit"] == 10
    assert (
        client.delete(
            f"/api/v1/conversations/{conversation_id}", headers=owner["headers"]
        ).status_code
        == 204
    )

    # Maintenance: recurring completion, skip, reopen
    task = client.post(
        "/api/v1/maintenance",
        json={
            "title": "Clean filter",
            "appliance_id": appliance_id,
            "due_date": (date.today() + timedelta(days=3)).isoformat(),
            "recurrence": "monthly",
        },
        headers=owner["headers"],
    )
    assert task.status_code == 201, task.text
    task_id = task.json()["id"]
    completed = client.post(
        f"/api/v1/maintenance/{task_id}/complete", headers=owner["headers"]
    )
    assert completed.status_code == 200
    tasks = client.get("/api/v1/maintenance", headers=owner["headers"]).json()
    assert tasks["total"] == 2
    spawned = next(item for item in tasks["items"] if item["status"] == "pending")
    skipped = client.put(
        f"/api/v1/maintenance/{spawned['id']}",
        json={"status": "skipped"},
        headers=owner["headers"],
    )
    assert skipped.json()["status"] == "skipped"
    reopened = client.put(
        f"/api/v1/maintenance/{spawned['id']}",
        json={"status": "pending"},
        headers=owner["headers"],
    )
    assert reopened.json()["status"] == "pending"

    # Warranty: create (expiring soon), edit, delete
    warranty = client.post(
        "/api/v1/warranties",
        json=_warranty_payload(appliance_id),
        headers=owner["headers"],
    )
    assert warranty.status_code == 201, warranty.text
    assert warranty.json()["status"] == "expiring_soon"
    warranty_id = warranty.json()["id"]
    updated = client.put(
        f"/api/v1/warranties/{warranty_id}",
        json={"coverage_summary": "Parts and labour."},
        headers=owner["headers"],
    )
    assert updated.status_code == 200
    assert (
        client.delete(
            f"/api/v1/warranties/{warranty_id}", headers=owner["headers"]
        ).status_code
        == 204
    )

    # Directory, then admin-only management
    assert (
        client.get("/api/v1/technicians", headers=owner["headers"]).json()["total"]
        == 0
    )
    backend = app.dependency_overrides[get_data_backend]()
    backend.update("users", owner["id"], {"role": "admin"})
    technician = client.post(
        "/api/v1/admin/technicians",
        json={
            "name": "Fictional Appliance Services",
            "service_categories": ["air_conditioner"],
            "service_area": "Example City",
        },
        headers=owner["headers"],
    )
    assert technician.status_code == 201, technician.text
    assert (
        client.get("/api/v1/technicians", headers=owner["headers"]).json()["total"]
        == 1
    )
    stats = client.get("/api/v1/admin/stats", headers=owner["headers"])
    assert stats.status_code == 200
    assert stats.json()["technicians_total"] == 1
    assert stats.json()["users_total"] == 1
    assert client.get("/api/v1/admin/users", headers=owner["headers"]).status_code == 200
    assert (
        client.get("/api/v1/admin/feedback", headers=owner["headers"]).status_code
        == 200
    )
    assert (
        client.get("/api/v1/admin/audit-logs", headers=owner["headers"]).status_code
        == 200
    )


def test_cross_account_isolation_and_admin_denial(client) -> None:
    owner = _account(client)
    intruder = _account(client)

    appliance = _appliance(client, owner["headers"])
    appliance_id = appliance["id"]
    assert (
        client.get(
            f"/api/v1/appliances/{appliance_id}", headers=intruder["headers"]
        ).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/v1/appliances/{appliance_id}",
            json={"name": "Hijacked"},
            headers=intruder["headers"],
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/appliances/{appliance_id}", headers=intruder["headers"]
        ).status_code
        == 404
    )
    assert (
        client.get("/api/v1/appliances", headers=intruder["headers"]).json()["total"]
        == 0
    )

    diagnosis = client.post(
        "/api/v1/diagnoses",
        json={"appliance_id": appliance_id, "symptoms": "Warm air only."},
        headers=owner["headers"],
    ).json()
    assert (
        client.get(
            f"/api/v1/diagnoses/{diagnosis['id']}", headers=intruder["headers"]
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/diagnoses/{diagnosis['id']}/feedback",
            json={"helpful": True},
            headers=intruder["headers"],
        ).status_code
        == 404
    )

    task = client.post(
        "/api/v1/maintenance",
        json={"title": "Private task", "due_date": date.today().isoformat()},
        headers=owner["headers"],
    ).json()
    assert (
        client.post(
            f"/api/v1/maintenance/{task['id']}/complete", headers=intruder["headers"]
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/maintenance/{task['id']}", headers=intruder["headers"]
        ).status_code
        == 404
    )

    warranty = client.post(
        "/api/v1/warranties",
        json=_warranty_payload(appliance_id),
        headers=owner["headers"],
    ).json()
    assert (
        client.get(
            f"/api/v1/warranties/{warranty['id']}", headers=intruder["headers"]
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/warranties/{warranty['id']}", headers=intruder["headers"]
        ).status_code
        == 404
    )

    conversation = client.post(
        "/api/v1/conversations", json={"title": "Private"}, headers=owner["headers"]
    ).json()
    conversation_id = conversation["id"]
    assert (
        client.get(
            f"/api/v1/conversations/{conversation_id}", headers=intruder["headers"]
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/conversations/{conversation_id}/exchange",
            json={"content": "Injected"},
            headers=intruder["headers"],
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/v1/conversations/{conversation_id}", headers=intruder["headers"]
        ).status_code
        == 404
    )

    # Normal users cannot reach admin endpoints at all.
    for path in ("/api/v1/admin/stats", "/api/v1/admin/users", "/api/v1/admin/audit-logs"):
        assert client.get(path, headers=intruder["headers"]).status_code == 403

    # A demo account can never administer, even with a tampered admin role.
    backend = app.dependency_overrides[get_data_backend]()
    backend.update("users", intruder["id"], {"role": "admin", "is_demo": True})
    denied = client.get("/api/v1/admin/stats", headers=intruder["headers"])
    assert denied.status_code == 403
