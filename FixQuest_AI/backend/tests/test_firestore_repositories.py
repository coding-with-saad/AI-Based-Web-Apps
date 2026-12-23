"""Firestore repository parity tests against an in-memory backend."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_data_backend, get_db, get_diagnosis_provider
from app.main import app
from app.ai.provider import DiagnosisProvider
from fakes.firestore import FakeFirestoreBackend

BASE = "/api/v1/appliances"
EMAILS = iter(f"fsuser{i}@example.com" for i in range(1, 200))


@pytest.fixture()
def backend() -> FakeFirestoreBackend:
    return FakeFirestoreBackend()


class _FakeProvider(DiagnosisProvider):
    name = "fake"

    async def generate(self, *, symptoms, category=None, appliance_context=None):
        return {
            "summary": "Airflow may be restricted.",
            "possible_causes": [
                {
                    "title": "Dirty filter",
                    "explanation": "Restricted airflow reduces cooling.",
                    "likelihood_label": "medium",
                }
            ],
            "safe_checks": ["Clean the filter with the power off."],
            "urgency": "low",
            "safety_warnings": ["Do not open electrical panels."],
            "recommended_next_steps": ["Contact a technician if it persists."],
            "professional_help_recommended": False,
            "disclaimer": "Advisory only.",
        }


@pytest.fixture()
def provider() -> _FakeProvider:
    return _FakeProvider()


@pytest.fixture()
def client(backend, provider):
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_data_backend] = lambda: backend
    app.dependency_overrides[get_diagnosis_provider] = lambda: provider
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
        json={"email": email, "password": password, "full_name": "Fire Store"},
    )
    assert response.status_code == 201, response.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200, login.text
    return {
        "id": response.json()["id"],
        "email": email,
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _appliance(**overrides) -> dict:
    payload = {
        "name": "Living Room AC",
        "category": "air_conditioner",
        "brand": "ExampleBrand",
        "model": "EX-1200",
        "purchase_date": "2025-06-15",
    }
    payload.update(overrides)
    return payload


def test_user_profile_and_duplicate_email(client) -> None:
    first = _register(client)
    assert first["id"]
    duplicate = client.post(
        "/api/v1/auth/register",
        json={
            "email": first["email"].upper(),
            "password": "ExamplePass123",
            "full_name": "Duplicate",
        },
    )
    assert duplicate.status_code == 409


def test_appliance_crud_is_owner_scoped(client) -> None:
    owner = _register(client)
    other = _register(client)

    created = client.post(BASE, json=_appliance(), headers=owner["headers"])
    assert created.status_code == 201, created.text
    appliance_id = created.json()["id"]

    assert (
        client.get(f"{BASE}/{appliance_id}", headers=other["headers"]).status_code
        == 404
    )
    assert (
        client.delete(f"{BASE}/{appliance_id}", headers=other["headers"]).status_code
        == 404
    )
    assert (
        client.get(BASE, headers=other["headers"]).json()["total"] == 0
    )

    updated = client.put(
        f"{BASE}/{appliance_id}",
        json={"name": "Bedroom AC"},
        headers=owner["headers"],
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Bedroom AC"

    deleted = client.delete(f"{BASE}/{appliance_id}", headers=owner["headers"])
    assert deleted.status_code == 200
    retired = client.get(f"{BASE}/{appliance_id}", headers=owner["headers"])
    assert retired.status_code == 200
    assert retired.json()["status"] == "retired"


def test_appliance_filter_search_and_pagination(client) -> None:
    owner = _register(client)
    for index in range(3):
        response = client.post(
            BASE,
            json=_appliance(
                name=f"Unit {index}",
                category="refrigerator" if index == 0 else "air_conditioner",
            ),
            headers=owner["headers"],
        )
        assert response.status_code == 201

    filtered = client.get(
        f"{BASE}?category=refrigerator", headers=owner["headers"]
    ).json()
    assert filtered["total"] == 1

    searched = client.get(f"{BASE}?search=unit%201", headers=owner["headers"]).json()
    assert searched["total"] == 1
    assert searched["items"][0]["name"] == "Unit 1"

    page = client.get(
        f"{BASE}?page=1&page_size=2", headers=owner["headers"]
    ).json()
    assert len(page["items"]) == 2
    assert page["total_pages"] == 2


def test_diagnosis_history_feedback_and_ownership(client) -> None:
    owner = _register(client)
    other = _register(client)
    appliance = client.post(BASE, json=_appliance(), headers=owner["headers"]).json()

    diagnosis = client.post(
        "/api/v1/diagnoses",
        json={
            "appliance_id": appliance["id"],
            "category": "air_conditioner",
            "symptoms": "AC runs but does not cool the room.",
        },
        headers=owner["headers"],
    )
    assert diagnosis.status_code == 201, diagnosis.text
    diagnosis_id = diagnosis.json()["id"]
    assert diagnosis.json()["input_summary"].startswith("AC runs")

    other_history = client.get("/api/v1/diagnoses", headers=other["headers"]).json()
    assert other_history["total"] == 0
    assert (
        client.get(
            f"/api/v1/diagnoses/{diagnosis_id}", headers=other["headers"]
        ).status_code
        == 404
    )

    feedback = client.post(
        f"/api/v1/diagnoses/{diagnosis_id}/feedback",
        json={"helpful": True, "note": "Useful."},
        headers=owner["headers"],
    )
    assert feedback.status_code == 201, feedback.text
    duplicate = client.post(
        f"/api/v1/diagnoses/{diagnosis_id}/feedback",
        json={"helpful": True},
        headers=owner["headers"],
    )
    assert duplicate.status_code == 409


def test_maintenance_completion_spawns_single_recurrence(client) -> None:
    owner = _register(client)
    due = (date.today() + timedelta(days=3)).isoformat()
    task = client.post(
        "/api/v1/maintenance",
        json={
            "title": "Clean filter",
            "due_date": due,
            "recurrence": "monthly",
        },
        headers=owner["headers"],
    )
    assert task.status_code == 201, task.text
    task_id = task.json()["id"]

    completed = client.post(
        f"/api/v1/maintenance/{task_id}/complete", headers=owner["headers"]
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["status"] == "completed"

    listed = client.get("/api/v1/maintenance", headers=owner["headers"]).json()
    assert listed["total"] == 2
    pending = [item for item in listed["items"] if item["status"] == "pending"]
    assert len(pending) == 1


def test_warranty_derived_status_and_soft_delete(client) -> None:
    owner = _register(client)
    appliance = client.post(BASE, json=_appliance(), headers=owner["headers"]).json()
    today = date.today()
    warranty = client.post(
        "/api/v1/warranties",
        json={
            "appliance_id": appliance["id"],
            "provider_name": "Example Warranty Co",
            "starts_on": (today - timedelta(days=10)).isoformat(),
            "expires_on": (today + timedelta(days=10)).isoformat(),
        },
        headers=owner["headers"],
    )
    assert warranty.status_code == 201, warranty.text
    assert warranty.json()["status"] == "expiring_soon"
    warranty_id = warranty.json()["id"]

    assert (
        client.delete(
            f"/api/v1/warranties/{warranty_id}", headers=owner["headers"]
        ).status_code
        == 204
    )
    listed = client.get("/api/v1/warranties", headers=owner["headers"]).json()
    assert listed["total"] == 0


def test_user_count_can_exclude_a_specific_id(backend) -> None:
    """Regression: ids are ObjectIds after hydration, so exclusion must stringify."""
    from bson import ObjectId

    from app.repositories.firestore_repositories import FirestoreUserRepository

    repo = FirestoreUserRepository(backend)
    first = repo.create_user(
        email="first@example.com", password_hash="x", full_name="First"
    )
    repo.create_user(email="second@example.com", password_hash="x", full_name="Second")
    admin_id = ObjectId("64b0000000000000000000aa")

    assert repo.count() == 2
    assert repo.count({"_id": {"$ne": first["_id"]}}) == 1
    assert repo.count({"_id": {"$ne": admin_id}}) == 2


def test_technician_directory_and_admin_stats(client) -> None:
    owner = _register(client)
    # Public directory is readable by authenticated users; there are no entries.
    directory = client.get("/api/v1/technicians", headers=owner["headers"])
    assert directory.status_code == 200
    assert directory.json()["total"] == 0

    # Promote to admin directly in the fake backend, then exercise admin stats.
    from app.core.time import utcnow

    backend = app.dependency_overrides[get_data_backend]()
    backend.update(
        "users",
        owner["id"],
        {"role": "admin", "updated_at": utcnow()},
    )
    # Re-login is unnecessary: role is read from the database per request.
    created = client.post(
        "/api/v1/admin/technicians",
        json={
            "name": "Example Technician",
            "service_categories": ["air_conditioner"],
            "service_area": "Example City",
        },
        headers=owner["headers"],
    )
    assert created.status_code == 201, created.text

    stats = client.get("/api/v1/admin/stats", headers=owner["headers"])
    assert stats.status_code == 200
    assert stats.json()["technicians_total"] == 1
    assert stats.json()["users_total"] == 1
