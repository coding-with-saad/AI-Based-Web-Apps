"""Maintenance planner CRUD, status, due-indicator, and recurrence tests."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.main import app

BASE = "/api/v1/maintenance"
APPLIANCES = "/api/v1/appliances"
EMAILS = iter(f"maint{i}@example.com" for i in range(1, 300))


def _today() -> date:
    return datetime.now(timezone.utc).date()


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


def _create_appliance(client: TestClient, headers: dict[str, str]) -> dict:
    response = client.post(
        APPLIANCES,
        json={"name": "Living Room AC", "category": "air_conditioner"},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def _payload(**overrides) -> dict:
    payload = {
        "title": "Clean AC filter",
        "description": "Example task.",
        "category": "air_conditioner",
        "due_date": (_today() + timedelta(days=5)).isoformat(),
        "recurrence": "none",
    }
    payload.update(overrides)
    return payload


def _create(client: TestClient, headers: dict[str, str], **overrides):
    return client.post(BASE, json=_payload(**overrides), headers=headers)


def test_requires_authentication(client: TestClient) -> None:
    assert client.get(BASE).status_code == 401
    assert client.post(BASE, json=_payload()).status_code == 401
    assert client.get(f"{BASE}/{ObjectId()}").status_code == 401
    assert client.put(f"{BASE}/{ObjectId()}", json={"title": "x"}).status_code == 401
    assert client.post(f"{BASE}/{ObjectId()}/complete").status_code == 401
    assert client.delete(f"{BASE}/{ObjectId()}").status_code == 401


def test_create_defaults_persistence_and_indicators(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)
    due = _today() + timedelta(days=5)

    response = _create(
        client,
        headers,
        appliance_id=appliance["id"],
        title="  Clean AC filter  ",
        description="  Example task.  ",
        due_date=due.isoformat(),
        recurrence="quarterly",
    )
    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "Clean AC filter"
    assert body["description"] == "Example task."
    assert body["appliance_id"] == appliance["id"]
    assert body["category"] == "air_conditioner"
    assert body["due_date"] == due.isoformat()
    assert body["recurrence"] == "quarterly"
    assert body["status"] == "pending"
    assert body["completed_at"] is None
    assert body["days_until_due"] == 5
    assert body["is_overdue"] is False
    assert body["is_upcoming"] is True
    assert body["created_at"].endswith("Z")
    assert body["updated_at"].endswith("Z")
    assert "owner_id" not in body
    # No notification/reminder delivery is claimed.
    assert not any(
        token in key for key in body for token in ("notif", "remind", "email", "push", "sms")
    )

    stored = db["maintenance_tasks"].find_one({"_id": ObjectId(body["id"])})
    assert stored is not None
    assert stored["owner_id"]
    assert stored["due_date"].date() == due
    assert stored["due_date"].hour == 0
    assert stored["due_date"].minute == 0


def test_create_without_appliance_and_optional_fields(client: TestClient) -> None:
    headers = _auth_headers(client)
    response = _create(
        client,
        headers,
        appliance_id=None,
        category=None,
        description=None,
        recurrence="none",
    )
    assert response.status_code == 201
    body = response.json()
    assert body["appliance_id"] is None
    assert body["category"] is None
    assert body["description"] is None
    assert body["recurrence"] == "none"


def test_create_validation_and_ownership(client: TestClient) -> None:
    headers = _auth_headers(client)
    other = _auth_headers(client)
    foreign = _create_appliance(client, other)

    assert _create(client, headers, title="").status_code == 422
    assert _create(client, headers, title="   ").status_code == 422
    assert _create(client, headers, title="x" * 121).status_code == 422
    assert _create(client, headers, description="x" * 2001).status_code == 422
    assert _create(client, headers, category="rocket").status_code == 422
    assert _create(client, headers, recurrence="weekly").status_code == 422
    assert _create(client, headers, due_date="not-a-date").status_code == 422
    assert _create(client, headers, status="completed").status_code == 422

    missing_due = _payload()
    missing_due.pop("due_date")
    assert client.post(BASE, json=missing_due, headers=headers).status_code == 422

    assert _create(client, headers, appliance_id="not-an-id").status_code == 404
    assert _create(client, headers, appliance_id=foreign["id"]).status_code == 404


def test_list_pagination_filters_and_ordering(client: TestClient) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)
    ten = _create(client, headers, due_date=(_today() + timedelta(days=10)).isoformat()).json()
    one = _create(client, headers, due_date=(_today() + timedelta(days=1)).isoformat()).json()
    five = _create(
        client, headers, due_date=(_today() + timedelta(days=5)).isoformat()
    ).json()

    listing = client.get(BASE, headers=headers).json()
    assert listing["total"] == 3
    assert [item["id"] for item in listing["items"]] == [one["id"], five["id"], ten["id"]]

    page = client.get(f"{BASE}?page=1&page_size=2", headers=headers).json()
    assert page["total"] == 3
    assert page["total_pages"] == 2
    assert len(page["items"]) == 2

    client.put(
        f"{BASE}/{five['id']}", json={"status": "completed"}, headers=headers
    )
    completed = client.get(f"{BASE}?status=completed", headers=headers).json()
    assert completed["total"] == 1
    assert completed["items"][0]["id"] == five["id"]

    pending = client.get(f"{BASE}?status=pending", headers=headers).json()
    assert pending["total"] == 2

    by_appliance = client.get(f"{BASE}?appliance_id={appliance['id']}", headers=headers)
    assert by_appliance.status_code == 200
    assert by_appliance.json()["total"] == 0

    due_before = client.get(f"{BASE}?due_before={_today().isoformat()}", headers=headers).json()
    assert due_before["total"] == 0

    assert client.get(f"{BASE}?status=done", headers=headers).status_code == 422
    assert client.get(f"{BASE}?appliance_id=not-an-id", headers=headers).status_code == 422
    assert client.get(f"{BASE}?due_before=not-a-date", headers=headers).status_code == 422


def test_detail_and_ownership_isolation(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    task = _create(client, owner).json()

    assert client.get(f"{BASE}/{task['id']}", headers=owner).status_code == 200
    assert client.get(f"{BASE}/{task['id']}", headers=intruder).status_code == 404
    assert client.get(f"{BASE}/not-an-id", headers=owner).status_code == 404
    assert client.get(BASE, headers=intruder).json()["total"] == 0


def test_relink_update_and_complete_are_owner_scoped(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    foreign_appliance = _create_appliance(client, intruder)
    task = _create(client, owner).json()
    url = f"{BASE}/{task['id']}"

    # An owner cannot attach a task to another user's appliance.
    assert (
        client.put(
            url, json={"appliance_id": foreign_appliance["id"]}, headers=owner
        ).status_code
        == 404
    )
    # An intruder can neither edit nor complete another user's task.
    assert client.put(url, json={"title": "Hijack"}, headers=intruder).status_code == 404
    assert client.post(f"{url}/complete", headers=intruder).status_code == 404
    unchanged = client.get(url, headers=owner).json()
    assert unchanged["title"] == task["title"]
    assert unchanged["status"] == "pending"
    assert unchanged["completed_at"] is None


def test_update_fields_and_status_transitions(client: TestClient) -> None:
    headers = _auth_headers(client)
    task = _create(client, headers, recurrence="none").json()
    url = f"{BASE}/{task['id']}"

    updated = client.put(
        url,
        json={
            "title": "  Clean filter and coils  ",
            "description": "  Updated.  ",
            "category": "refrigerator",
            "due_date": (_today() + timedelta(days=2)).isoformat(),
            "recurrence": "monthly",
        },
        headers=headers,
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["title"] == "Clean filter and coils"
    assert body["description"] == "Updated."
    assert body["category"] == "refrigerator"
    assert body["recurrence"] == "monthly"

    assert client.put(url, json={}, headers=headers).status_code == 422
    assert client.put(url, json={"title": None}, headers=headers).status_code == 422
    assert client.put(url, json={"due_date": None}, headers=headers).status_code == 422
    assert client.put(url, json={"status": None}, headers=headers).status_code == 422
    assert client.put(url, json={"unknown": 1}, headers=headers).status_code == 422
    assert client.put(url, json={"status": "done"}, headers=headers).status_code == 422

    completed = client.put(url, json={"status": "completed"}, headers=headers).json()
    assert completed["status"] == "completed"
    assert completed["completed_at"].endswith("Z")

    reopened = client.put(url, json={"status": "pending"}, headers=headers).json()
    assert reopened["status"] == "pending"
    assert reopened["completed_at"] is None

    skipped = client.put(url, json={"status": "skipped"}, headers=headers).json()
    assert skipped["status"] == "skipped"
    assert skipped["completed_at"] is None

    intruder = _auth_headers(client)
    assert client.put(url, json={"title": "Hijack"}, headers=intruder).status_code == 404


def test_complete_sets_time_and_creates_next_occurrence(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)
    task = _create(
        client,
        headers,
        appliance_id=appliance["id"],
        due_date="2026-01-31",
        recurrence="monthly",
    ).json()

    response = client.post(f"{BASE}/{task['id']}/complete", headers=headers)
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "completed"
    assert body["completed_at"].endswith("Z")

    listing = client.get(BASE, headers=headers).json()
    assert listing["total"] == 2
    next_task = next(item for item in listing["items"] if item["id"] != task["id"])
    assert next_task["status"] == "pending"
    assert next_task["due_date"] == "2026-02-28"
    assert next_task["recurrence"] == "monthly"
    assert next_task["appliance_id"] == appliance["id"]
    assert next_task["title"] == task["title"]
    assert next_task["completed_at"] is None

    # Completing again does not duplicate the next occurrence.
    again = client.post(f"{BASE}/{task['id']}/complete", headers=headers)
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "CONFLICT"
    assert db["maintenance_tasks"].count_documents({}) == 2


def test_complete_rejects_skipped_task(client: TestClient) -> None:
    headers = _auth_headers(client)
    task = _create(client, headers).json()
    client.put(f"{BASE}/{task['id']}", json={"status": "skipped"}, headers=headers)

    response = client.post(f"{BASE}/{task['id']}/complete", headers=headers)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "CONFLICT"


@pytest.mark.parametrize(
    ("start", "recurrence", "expected"),
    [
        ("2026-01-31", "monthly", "2026-02-28"),
        ("2024-02-29", "annual", "2025-02-28"),
        ("2025-11-30", "quarterly", "2026-02-28"),
        ("2025-08-31", "semi_annual", "2026-02-28"),
        ("2024-02-29", "semi_annual", "2024-08-29"),
    ],
)
def test_recurrence_date_boundaries(
    client: TestClient, start: str, recurrence: str, expected: str
) -> None:
    headers = _auth_headers(client)
    task = _create(client, headers, due_date=start, recurrence=recurrence).json()
    assert client.post(f"{BASE}/{task['id']}/complete", headers=headers).status_code == 200

    listing = client.get(BASE, headers=headers).json()
    next_task = next(item for item in listing["items"] if item["id"] != task["id"])
    assert next_task["due_date"] == expected


def test_non_recurring_completion_creates_nothing(client: TestClient) -> None:
    headers = _auth_headers(client)
    task = _create(client, headers, recurrence="none").json()
    assert client.post(f"{BASE}/{task['id']}/complete", headers=headers).status_code == 200
    assert client.get(BASE, headers=headers).json()["total"] == 1


def test_server_side_overdue_and_upcoming_indicators(client: TestClient) -> None:
    headers = _auth_headers(client)

    overdue = _create(
        client, headers, due_date=(_today() - timedelta(days=1)).isoformat()
    ).json()
    assert overdue["days_until_due"] == -1
    assert overdue["is_overdue"] is True
    assert overdue["is_upcoming"] is False

    due_today = _create(client, headers, due_date=_today().isoformat()).json()
    assert due_today["days_until_due"] == 0
    assert due_today["is_overdue"] is False
    assert due_today["is_upcoming"] is True

    window_edge = _create(
        client, headers, due_date=(_today() + timedelta(days=7)).isoformat()
    ).json()
    assert window_edge["is_upcoming"] is True

    beyond_window = _create(
        client, headers, due_date=(_today() + timedelta(days=8)).isoformat()
    ).json()
    assert beyond_window["is_upcoming"] is False
    assert beyond_window["is_overdue"] is False

    far_future = _create(
        client, headers, due_date=(_today() + timedelta(days=30)).isoformat()
    ).json()
    assert far_future["is_upcoming"] is False
    assert far_future["is_overdue"] is False

    completed_overdue = client.put(
        f"{BASE}/{overdue['id']}", json={"status": "completed"}, headers=headers
    ).json()
    assert completed_overdue["is_overdue"] is False
    assert completed_overdue["is_upcoming"] is False


def test_delete_is_owner_scoped(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    intruder = _auth_headers(client)
    task = _create(client, headers).json()

    assert client.delete(f"{BASE}/{task['id']}", headers=intruder).status_code == 404
    assert db["maintenance_tasks"].count_documents({}) == 1

    response = client.delete(f"{BASE}/{task['id']}", headers=headers)
    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"{BASE}/{task['id']}", headers=headers).status_code == 404
    assert client.get(BASE, headers=headers).json()["total"] == 0
    # Soft delete: the record is retained but hidden from owner-facing queries.
    stored = db["maintenance_tasks"].find_one({"_id": ObjectId(task["id"])})
    assert stored is not None
    assert stored.get("deleted_at") is not None
    assert client.delete(f"{BASE}/not-an-id", headers=headers).status_code == 404
