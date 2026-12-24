"""Phase 6 in-app notifications: eligibility, isolation, dedup, and routes."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_data_backend, get_db, get_diagnosis_provider
from app.db.indexes import ensure_indexes
from app.main import app
from app.repositories.appliances import ApplianceRepository
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.notifications import NotificationRepository
from app.repositories.warranties import WarrantyRepository
from app.services.notification_service import generate_reminders
from fakes.firestore import FakeFirestoreBackend

BASE = "/api/v1/notifications"
MAINTENANCE = "/api/v1/maintenance"
WARRANTIES = "/api/v1/warranties"
APPLIANCES = "/api/v1/appliances"
EMAILS = iter(f"notify{i}@example.com" for i in range(1, 500))


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _iso(days: int) -> str:
    return (_today() + timedelta(days=days)).isoformat()


def _auth(client: TestClient, email: str | None = None) -> dict:
    email = email or next(EMAILS)
    password = "ExamplePass123"
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Notify User"},
    )
    assert registered.status_code == 201, registered.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200, login.text
    return {
        "id": registered.json()["id"],
        "email": email,
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _appliance(client: TestClient, headers: dict, name: str = "Kitchen Fridge") -> dict:
    response = client.post(
        APPLIANCES,
        json={"name": name, "category": "refrigerator"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _task(
    client: TestClient,
    headers: dict,
    *,
    title: str = "Clean filter",
    due_days: int = 3,
    appliance_id: str | None = None,
    recurrence: str = "none",
) -> dict:
    response = client.post(
        MAINTENANCE,
        json={
            "title": title,
            "due_date": _iso(due_days),
            "appliance_id": appliance_id,
            "recurrence": recurrence,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _warranty(
    client: TestClient,
    headers: dict,
    *,
    provider: str = "Example Warranty Co",
    start_days: int = -10,
    expiry_days: int = 10,
    appliance_id: str | None = None,
) -> dict:
    response = client.post(
        WARRANTIES,
        json={
            "provider_name": provider,
            "starts_on": _iso(start_days),
            "expires_on": _iso(expiry_days),
            "appliance_id": appliance_id,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture()
def db():
    database = mongomock.MongoClient()["fixquest_ai_test"]
    ensure_indexes(database)
    return database


@pytest.fixture()
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def test_notifications_require_authentication(client: TestClient) -> None:
    assert client.get(BASE).status_code == 401
    assert client.get(f"{BASE}/unread-count").status_code == 401
    assert client.post(f"{BASE}/generate").status_code == 401
    assert client.post(f"{BASE}/read-all").status_code == 401
    assert client.post(f"{BASE}/{ObjectId()}/read").status_code == 401


def test_generation_eligibility_and_dedup(client: TestClient) -> None:
    owner = _auth(client)
    headers = owner["headers"]
    appliance = _appliance(client, headers)

    # Eligible maintenance reminders: due today, due at the 7-day boundary,
    # overdue, and an unlinked task due soon.
    _task(client, headers, title="Due today", due_days=0, appliance_id=appliance["id"])
    _task(client, headers, title="Due at boundary", due_days=7)
    _task(client, headers, title="Overdue task", due_days=-2, appliance_id=appliance["id"])
    _task(client, headers, title="Unlinked due", due_days=1)

    # Ineligible maintenance records.
    _task(client, headers, title="Too far ahead", due_days=8)
    completed = _task(client, headers, title="Completed task", due_days=-1)
    assert (
        client.post(f"{MAINTENANCE}/{completed['id']}/complete", headers=headers).status_code
        == 200
    )
    skipped = _task(client, headers, title="Skipped task", due_days=2)
    assert (
        client.put(
            f"{MAINTENANCE}/{skipped['id']}",
            json={"status": "skipped"},
            headers=headers,
        ).status_code
        == 200
    )
    deleted = _task(client, headers, title="Deleted task", due_days=2)
    assert client.delete(f"{MAINTENANCE}/{deleted['id']}", headers=headers).status_code == 204

    retired_appliance = _appliance(client, headers, name="Retired AC")
    _task(
        client,
        headers,
        title="Task on retired appliance",
        due_days=2,
        appliance_id=retired_appliance["id"],
    )
    assert (
        client.delete(f"{APPLIANCES}/{retired_appliance['id']}", headers=headers).status_code
        == 200
    )

    # Eligible warranties: 30-day boundary and an unlinked warranty due soon.
    _warranty(client, headers, provider="Boundary Warranty", expiry_days=30)
    _warranty(client, headers, provider="Unlinked Warranty", expiry_days=5)

    # Ineligible warranty records.
    _warranty(client, headers, provider="Outside Window", expiry_days=31)
    _warranty(client, headers, provider="Expired Warranty", expiry_days=-1)
    _warranty(
        client,
        headers,
        provider="Not Started Warranty",
        start_days=1,
        expiry_days=10,
    )
    deleted_warranty = _warranty(
        client, headers, provider="Deleted Warranty", expiry_days=5
    )
    assert (
        client.delete(
            f"{WARRANTIES}/{deleted_warranty['id']}", headers=headers
        ).status_code
        == 204
    )
    _warranty(
        client,
        headers,
        provider="Retired Appliance Warranty",
        expiry_days=5,
        appliance_id=retired_appliance["id"],
    )

    # Explicit authenticated trigger creates each reminder once.
    generated = client.post(f"{BASE}/generate", headers=headers)
    assert generated.status_code == 200, generated.text
    assert generated.json() == {"created": 6, "unread_count": 6}

    repeated = client.post(f"{BASE}/generate", headers=headers)
    assert repeated.status_code == 200
    assert repeated.json() == {"created": 0, "unread_count": 6}

    listing = client.get(f"{BASE}?page=1&page_size=50", headers=headers)
    assert listing.status_code == 200, listing.text
    body = listing.json()
    assert body["total"] == 6
    types = [item["type"] for item in body["items"]]
    assert types.count("maintenance_due") == 3
    assert types.count("overdue_maintenance") == 1
    assert types.count("warranty_expiry") == 2

    for item in body["items"]:
        assert item["is_read"] is False
        assert item["read_at"] is None
        assert item["dedup_key"]
        assert item["source_id"]
        assert item["created_at"].endswith("Z")
        assert item["updated_at"].endswith("Z")
        assert "owner_id" not in item
    titles = {item["title"] for item in body["items"]}
    assert "Due today" in " ".join(item["message"] for item in body["items"])
    assert len(titles) >= 3

    # Listing itself is an authenticated generation trigger and stays idempotent.
    again = client.get(f"{BASE}?page=1&page_size=50", headers=headers).json()
    assert again["total"] == 6


def test_list_is_paginated_and_read_actions_are_owner_scoped(client: TestClient) -> None:
    owner = _auth(client)
    other = _auth(client)
    for index in range(3):
        _task(
            client,
            owner["headers"],
            title=f"Owner task {index}",
            due_days=index,
        )
    _task(client, other["headers"], title="Other task", due_days=1)

    first_page = client.get(f"{BASE}?page=1&page_size=2", headers=owner["headers"])
    assert first_page.status_code == 200
    page1 = first_page.json()
    assert page1["total"] == 3
    assert page1["total_pages"] == 2
    assert len(page1["items"]) == 2
    second_page = client.get(f"{BASE}?page=2&page_size=2", headers=owner["headers"]).json()
    assert len(second_page["items"]) == 1
    ids = {item["id"] for item in page1["items"] + second_page["items"]}
    assert len(ids) == 3

    assert client.get(f"{BASE}?page=0", headers=owner["headers"]).status_code == 422
    assert client.get(f"{BASE}?page_size=101", headers=owner["headers"]).status_code == 422

    assert client.get(f"{BASE}/unread-count", headers=owner["headers"]).json() == {
        "unread_count": 3
    }
    other_listing = client.get(BASE, headers=other["headers"]).json()
    assert other_listing["total"] == 1
    assert "Other task" in other_listing["items"][0]["message"]

    target_id = page1["items"][0]["id"]
    # Another owner cannot read or mark the target notification.
    assert (
        client.post(f"{BASE}/{target_id}/read", headers=other["headers"]).status_code
        == 404
    )
    assert (
        client.post(f"{BASE}/not-an-id/read", headers=owner["headers"]).status_code
        == 404
    )
    assert (
        client.post(f"{BASE}/read-all", headers=other["headers"]).json()
        == {"updated": 1, "unread_count": 0}
    )
    # Owner's notifications are untouched by the other owner's actions.
    assert client.get(f"{BASE}/unread-count", headers=owner["headers"]).json() == {
        "unread_count": 3
    }

    marked = client.post(f"{BASE}/{target_id}/read", headers=owner["headers"])
    assert marked.status_code == 200, marked.text
    marked_body = marked.json()
    assert marked_body["id"] == target_id
    assert marked_body["is_read"] is True
    assert marked_body["read_at"].endswith("Z")

    # Marking the same record again is idempotent and keeps the original read_at.
    marked_again = client.post(f"{BASE}/{target_id}/read", headers=owner["headers"])
    assert marked_again.status_code == 200
    assert marked_again.json()["read_at"] == marked_body["read_at"]
    assert client.get(f"{BASE}/unread-count", headers=owner["headers"]).json() == {
        "unread_count": 2
    }

    all_read = client.post(f"{BASE}/read-all", headers=owner["headers"])
    assert all_read.status_code == 200
    assert all_read.json() == {"updated": 2, "unread_count": 0}
    assert client.get(f"{BASE}/unread-count", headers=owner["headers"]).json() == {
        "unread_count": 0
    }
    assert (
        client.post(f"{BASE}/read-all", headers=owner["headers"]).json()
        == {"updated": 0, "unread_count": 0}
    )
    listing = client.get(BASE, headers=owner["headers"]).json()
    assert all(item["is_read"] for item in listing["items"])
    assert all(item["read_at"] for item in listing["items"])


def test_concurrent_generation_is_idempotent(client: TestClient, db) -> None:
    owner = _auth(client)
    _task(client, owner["headers"], title="Concurrent reminder", due_days=2)
    owner_id = ObjectId(owner["id"])

    notification_repo = NotificationRepository(db)
    maintenance_repo = MaintenanceRepository(db)
    warranty_repo = WarrantyRepository(db)
    appliance_repo = ApplianceRepository(db)

    def run_generation() -> int:
        return generate_reminders(
            notification_repo,
            maintenance_repo,
            warranty_repo,
            appliance_repo,
            owner_id,
        )

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: run_generation(), range(8)))

    assert sum(results) == 1
    assert db["notifications"].count_documents({"owner_id": owner_id}) == 1
    assert client.get(f"{BASE}/unread-count", headers=owner["headers"]).json() == {
        "unread_count": 1
    }


def test_mongo_notification_repository_dedup_and_read_methods(db) -> None:
    owner_id = ObjectId()
    other_id = ObjectId()
    repo = NotificationRepository(db)

    first, created = repo.create_if_absent(
        owner_id,
        {
            "type": "maintenance_due",
            "title": "Maintenance due soon",
            "message": "Task is due soon.",
            "source_type": "maintenance_task",
            "source_id": "task-1",
            "dedup_key": "maintenance:task-1:due_7d",
        },
    )
    assert created is True
    assert first["owner_id"] == owner_id
    assert first["is_read"] is False
    assert first["read_at"] is None

    duplicate, created_again = repo.create_if_absent(
        owner_id,
        {
            "type": "maintenance_due",
            "title": "Maintenance due soon",
            "message": "Task is due soon.",
            "source_type": "maintenance_task",
            "source_id": "task-1",
            "dedup_key": "maintenance:task-1:due_7d",
        },
    )
    assert created_again is False
    assert duplicate["_id"] == first["_id"]
    assert repo.count_unread(owner_id) == 1

    # The same dedup key for another owner is a separate record.
    other_doc, other_created = repo.create_if_absent(
        other_id,
        {
            "type": "maintenance_due",
            "title": "Maintenance due soon",
            "message": "Task is due soon.",
            "source_type": "maintenance_task",
            "source_id": "task-1",
            "dedup_key": "maintenance:task-1:due_7d",
        },
    )
    assert other_created is True
    assert other_doc["_id"] != first["_id"]

    items, total = repo.list_by_owner(owner_id, skip=0, limit=10)
    assert total == 1
    assert [item["_id"] for item in items] == [first["_id"]]
    assert repo.get_by_id(other_id, first["_id"]) is None
    assert repo.mark_read(other_id, first["_id"]) is None

    marked = repo.mark_read(owner_id, first["_id"])
    assert marked is not None
    assert marked["is_read"] is True
    read_at = marked["read_at"]
    assert read_at is not None
    marked_again = repo.mark_read(owner_id, first["_id"])
    assert marked_again is not None
    assert marked_again["read_at"] == read_at
    assert repo.count_unread(owner_id) == 0
    assert repo.count_unread(other_id) == 1

    assert repo.mark_all_read(other_id) == 1
    assert repo.count_unread(other_id) == 0
    assert repo.mark_all_read(other_id) == 0


@pytest.fixture()
def firestore_client():
    backend = FakeFirestoreBackend()
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_data_backend] = lambda: backend
    app.dependency_overrides[get_diagnosis_provider] = lambda: None
    try:
        with TestClient(app) as test_client:
            yield test_client, backend
    finally:
        app.dependency_overrides.clear()


def test_firestore_notification_parity_and_owner_isolation(firestore_client) -> None:
    client, backend = firestore_client
    owner = _auth(client)
    other = _auth(client)

    _task(client, owner["headers"], title="FS overdue", due_days=-1)
    _task(client, owner["headers"], title="FS due soon", due_days=4)
    _warranty(client, owner["headers"], provider="FS Warranty", expiry_days=12)
    _task(client, other["headers"], title="Other user's task", due_days=1)

    generated = client.post(f"{BASE}/generate", headers=owner["headers"])
    assert generated.status_code == 200, generated.text
    assert generated.json() == {"created": 3, "unread_count": 3}
    assert client.post(f"{BASE}/generate", headers=owner["headers"]).json() == {
        "created": 0,
        "unread_count": 3,
    }

    body = client.get(BASE, headers=owner["headers"]).json()
    assert body["total"] == 3
    assert {item["type"] for item in body["items"]} == {
        "maintenance_due",
        "overdue_maintenance",
        "warranty_expiry",
    }
    other_body = client.get(BASE, headers=other["headers"]).json()
    assert other_body["total"] == 1
    assert "Other user's task" in other_body["items"][0]["message"]

    target = body["items"][0]
    assert (
        client.post(
            f"{BASE}/{target['id']}/read", headers=other["headers"]
        ).status_code
        == 404
    )
    marked = client.post(f"{BASE}/{target['id']}/read", headers=owner["headers"])
    assert marked.status_code == 200
    assert marked.json()["is_read"] is True
    assert client.get(f"{BASE}/unread-count", headers=owner["headers"]).json() == {
        "unread_count": 2
    }

    assert client.post(f"{BASE}/read-all", headers=owner["headers"]).json() == {
        "updated": 2,
        "unread_count": 0,
    }
    assert client.get(BASE, headers=owner["headers"]).json()["total"] == 3
    assert all(
        item["is_read"]
        for item in client.get(BASE, headers=owner["headers"]).json()["items"]
    )
    # Owner subcollections are separate in the Firestore layout.
    assert backend.query(f"users/{other['id']}/notifications")
    assert len(backend.query(f"users/{owner['id']}/notifications")) == 3


def test_legacy_compatibility_mount_serves_notifications(client: TestClient) -> None:
    owner = _auth(client)
    _task(client, owner["headers"], due_days=1)
    assert client.get("/api/notifications", headers=owner["headers"]).status_code == 200
    assert (
        client.get("/api/notifications/unread-count", headers=owner["headers"]).json()
        == {"unread_count": 1}
    )
