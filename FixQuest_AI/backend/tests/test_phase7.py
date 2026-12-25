"""Phase 7: dashboard, search/filter, safety, throttling, snooze/templates tests.

Every integration test runs against both the MongoDB (mongomock) backend and
the in-memory Firestore backend so parity is exercised through the real routes.
"""

from __future__ import annotations

import itertools
from datetime import date, datetime, timedelta, timezone

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.ai.provider import DiagnosisProvider
from app.core.deps import get_data_backend, get_db, get_diagnosis_provider
from app.core.time import utcnow
from app.db.indexes import ensure_indexes
from app.main import app
from app.repositories.appliances import ApplianceRepository
from app.repositories.firestore_repositories import (
    FirestoreMaintenanceRepository,
    FirestoreNotificationRepository,
)
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.notifications import NotificationRepository
from app.repositories.warranties import WarrantyRepository
from app.services.maintenance_service import (
    _deterministic_occurrence_id,
    _maybe_spawn_next_occurrence,
)
from app.services.notification_service import generate_reminders
from fakes.firestore import FakeFirestoreBackend

EMAILS = itertools.count(1)

APPLIANCES = "/api/v1/appliances"
MAINTENANCE = "/api/v1/maintenance"
WARRANTIES = "/api/v1/warranties"
DIAGNOSES = "/api/v1/diagnoses"
CONVERSATIONS = "/api/v1/conversations"
NOTIFICATIONS = "/api/v1/notifications"
DASHBOARD = "/api/v1/dashboard/summary"
ADMIN = "/api/v1/admin"


class RecordingProvider(DiagnosisProvider):
    name = "phase7-fake"

    def __init__(self) -> None:
        self.calls: list[dict] = []

    async def generate(self, *, symptoms, category=None, appliance_context=None):
        self.calls.append(
            {
                "symptoms": symptoms,
                "category": category,
                "appliance_context": appliance_context,
            }
        )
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


@pytest.fixture(params=["mongo", "firestore"])
def api(request):
    provider = RecordingProvider()
    if request.param == "mongo":
        store = mongomock.MongoClient()["fixquest_ai_test"]
        ensure_indexes(store)
        app.dependency_overrides[get_db] = lambda: store
    else:
        store = FakeFirestoreBackend()
        app.dependency_overrides[get_db] = lambda: None
        app.dependency_overrides[get_data_backend] = lambda: store
    app.dependency_overrides[get_diagnosis_provider] = lambda: provider
    try:
        with TestClient(app) as client:
            yield client, store, provider
    finally:
        app.dependency_overrides.clear()


def _is_firestore(store) -> bool:
    return isinstance(store, FakeFirestoreBackend)


def _register(client: TestClient) -> dict:
    email = f"phase7{next(EMAILS)}@example.com"
    password = "ExamplePass123"
    registered = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Phase Seven"},
    )
    assert registered.status_code == 201, registered.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200, login.text
    return {
        "id": registered.json()["id"],
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
        "password": password,
        "email": email,
    }


def _promote_admin(store, user_id: str) -> None:
    if _is_firestore(store):
        store.update("users", user_id, {"role": "admin"})
    else:
        store["users"].update_one(
            {"_id": ObjectId(user_id)}, {"$set": {"role": "admin"}}
        )


def _days(offset: int) -> str:
    return (datetime.now(timezone.utc).date() + timedelta(days=offset)).isoformat()


def _appliance(client: TestClient, headers: dict, **overrides) -> dict:
    payload = {
        "name": "Living Room AC",
        "category": "air_conditioner",
        "brand": "ExampleBrand",
        "model": "EX-1200",
    }
    payload.update(overrides)
    response = client.post(APPLIANCES, json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def _task(client: TestClient, headers: dict, **overrides) -> dict:
    payload = {"title": "Clean filter", "due_date": _days(3)}
    payload.update(overrides)
    response = client.post(MAINTENANCE, json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def _warranty(client: TestClient, headers: dict, **overrides) -> dict:
    payload = {
        "provider_name": "Acme Home Warranty",
        "starts_on": _days(-10),
        "expires_on": _days(10),
    }
    payload.update(overrides)
    response = client.post(WARRANTIES, json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def _diagnosis(client: TestClient, headers: dict, **overrides) -> dict:
    payload = {
        "category": "air_conditioner",
        "symptoms": "The AC blows warm air and makes a rattling noise.",
    }
    payload.update(overrides)
    response = client.post(DIAGNOSES, json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_dashboard_summary_aggregates_and_isolates_owner(api) -> None:
    client, store, provider = api
    owner = _register(client)
    other = _register(client)
    headers = owner["headers"]

    first = _appliance(client, headers, name="Living Room AC")
    _appliance(client, headers, name="Kitchen Fridge", category="refrigerator")
    retired = _appliance(client, headers, name="Old AC")
    assert client.delete(f"{APPLIANCES}/{retired['id']}", headers=headers).status_code == 200

    _task(client, headers, title="Replace belt", due_date=_days(-2), appliance_id=first["id"])
    _task(client, headers, title="Clean filter", due_date=_days(3))
    _task(client, headers, title="Deep service", due_date=_days(30))
    completed = _task(client, headers, title="Already done", due_date=_days(-1))
    assert client.post(f"{MAINTENANCE}/{completed['id']}/complete", headers=headers).status_code == 200
    skipped = _task(client, headers, title="Skipped task", due_date=_days(2))
    assert (
        client.put(
            f"{MAINTENANCE}/{skipped['id']}", json={"status": "skipped"}, headers=headers
        ).status_code
        == 200
    )

    _warranty(
        client,
        headers,
        provider_name="Active Co",
        starts_on=_days(-10),
        expires_on=_days(100),
    )
    _warranty(
        client,
        headers,
        provider_name="Expiring Co",
        appliance_id=first["id"],
        starts_on=_days(-10),
        expires_on=_days(10),
    )
    _warranty(
        client,
        headers,
        provider_name="Expired Co",
        starts_on=_days(-200),
        expires_on=_days(-5),
    )
    _warranty(
        client,
        headers,
        provider_name="Future Co",
        starts_on=_days(5),
        expires_on=_days(200),
    )

    diagnosis = _diagnosis(client, headers, appliance_id=first["id"])
    assert provider.calls
    generated = client.post(f"{NOTIFICATIONS}/generate", headers=headers)
    assert generated.status_code == 200, generated.text
    assert generated.json()["created"] == 3
    items = client.get(NOTIFICATIONS, headers=headers).json()["items"]
    assert len(items) == 3
    read_one = client.post(
        f"{NOTIFICATIONS}/{items[0]['id']}/read", headers=headers
    )
    assert read_one.status_code == 200

    summary = client.get(DASHBOARD, headers=headers)
    assert summary.status_code == 200, summary.text
    body = summary.json()
    assert body["active_appliances"] == 2
    assert body["archived_appliances"] == 1
    assert body["pending_maintenance"] == 3
    assert body["maintenance_due_soon"] == 1
    assert body["maintenance_overdue"] == 1
    assert body["warranties_total"] == 4
    assert body["warranties_expiring_soon"] == 1
    assert body["warranties_expired"] == 1
    assert body["diagnoses_total"] == 1
    assert body["unread_notifications"] == 2
    assert {item["name"] for item in body["recent_appliances"]} == {
        "Living Room AC",
        "Kitchen Fridge",
    }
    assert {item["title"] for item in body["recent_maintenance"]} == {
        "Replace belt",
        "Clean filter",
        "Deep service",
    }
    assert body["recent_diagnoses"][0]["id"] == diagnosis["id"]
    assert body["expiring_warranties"][0]["provider_name"] == "Expiring Co"

    # The legacy /api prefix is also mounted for the summary route.
    assert client.get("/api/dashboard/summary", headers=headers).status_code == 200

    # Another owner sees none of the first owner's records.
    other_summary = client.get(DASHBOARD, headers=other["headers"])
    assert other_summary.status_code == 200
    other_body = other_summary.json()
    assert other_body["active_appliances"] == 0
    assert other_body["archived_appliances"] == 0
    assert other_body["pending_maintenance"] == 0
    assert other_body["warranties_total"] == 0
    assert other_body["diagnoses_total"] == 0
    assert other_body["unread_notifications"] == 0
    assert other_body["recent_appliances"] == []
    assert other_body["recent_maintenance"] == []
    assert other_body["recent_diagnoses"] == []
    assert other_body["expiring_warranties"] == []

    _appliance(client, other["headers"], name="Other AC")
    _task(client, other["headers"], title="Other task", due_date=_days(1))
    other_after = client.get(DASHBOARD, headers=other["headers"]).json()
    assert other_after["active_appliances"] == 1
    assert other_after["pending_maintenance"] == 1
    assert [item["name"] for item in other_after["recent_appliances"]] == ["Other AC"]

    assert client.get(DASHBOARD).status_code == 401


def test_server_side_search_filters_and_pagination(api) -> None:
    client, store, provider = api
    owner = _register(client)
    other = _register(client)
    headers = owner["headers"]
    other_headers = other["headers"]

    # Appliances: search, category, status (defaults to active), pagination.
    ac = _appliance(client, headers, name="Living Room AC", model="EX-1200")
    _appliance(
        client,
        headers,
        name="Kitchen Fridge",
        category="refrigerator",
        brand="ChillCo",
        model="FR-900",
    )
    _appliance(client, other_headers, name="Other Fridge", category="refrigerator")

    fridge = client.get(f"{APPLIANCES}?search=fridge", headers=headers).json()
    assert fridge["total"] == 1
    assert fridge["items"][0]["name"] == "Kitchen Fridge"
    refrigerators = client.get(
        f"{APPLIANCES}?category=refrigerator", headers=headers
    ).json()
    assert refrigerators["total"] == 1
    page_one = client.get(
        f"{APPLIANCES}?page=1&page_size=1", headers=headers
    ).json()
    page_two = client.get(
        f"{APPLIANCES}?page=2&page_size=1", headers=headers
    ).json()
    assert page_one["total"] == 2 and page_one["total_pages"] == 2
    assert len(page_one["items"]) == 1 and len(page_two["items"]) == 1
    assert page_one["items"][0]["id"] != page_two["items"][0]["id"]

    # Maintenance: search title/description, status, owner isolation.
    _task(client, headers, title="Clean AC filter", due_date=_days(2))
    _task(client, headers, title="Replace fridge gasket", due_date=_days(5))
    _task(client, other_headers, title="Clean AC filter", due_date=_days(2))
    assert client.get(f"{MAINTENANCE}?search=filter", headers=headers).json()[
        "total"
    ] == 1
    gasket = client.get(f"{MAINTENANCE}?search=gasket", headers=headers).json()
    assert gasket["total"] == 1
    assert gasket["items"][0]["title"] == "Replace fridge gasket"
    assert client.get(
        f"{MAINTENANCE}?search=filter", headers=other_headers
    ).json()["total"] == 1
    assert client.get(
        f"{MAINTENANCE}?status=completed", headers=headers
    ).json()["total"] == 0

    # Diagnoses: search symptoms, urgency and appliance filters.
    _diagnosis(
        client,
        headers,
        appliance_id=ac["id"],
        symptoms="AC blows warm air loudly in the living room.",
    )
    _diagnosis(
        client,
        headers,
        symptoms="Fridge makes a rattling noise at night.",
    )
    _diagnosis(client, other_headers, symptoms="Other warm machine noise.")
    warm = client.get(f"{DIAGNOSES}?search=warm", headers=headers).json()
    assert warm["total"] == 1
    assert "AC blows warm" in warm["items"][0]["symptoms"]
    assert client.get(f"{DIAGNOSES}?search=rattling", headers=headers).json()[
        "total"
    ] == 1
    assert client.get(f"{DIAGNOSES}?urgency=low", headers=headers).json()[
        "total"
    ] == 2
    assert client.get(
        f"{DIAGNOSES}?appliance_id={ac['id']}", headers=headers
    ).json()["total"] == 1
    # Regex metacharacters are treated literally (no 500, no accidental match).
    assert client.get(
        f"{DIAGNOSES}?search=%28", headers=headers
    ).status_code == 200

    # Warranties: search provider/policy and derived status filter.
    _warranty(
        client,
        headers,
        provider_name="Acme Home Warranty",
        policy_number="POL-111",
        starts_on=_days(-10),
        expires_on=_days(10),
    )
    _warranty(
        client,
        headers,
        provider_name="SafeGuard Cover",
        policy_number="POL-222",
        starts_on=_days(-10),
        expires_on=_days(100),
    )
    acme = client.get(f"{WARRANTIES}?search=acme", headers=headers).json()
    assert acme["total"] == 1
    assert acme["items"][0]["status"] == "expiring_soon"
    assert client.get(
        f"{WARRANTIES}?status=active", headers=headers
    ).json()["total"] == 1
    assert client.get(
        f"{WARRANTIES}?search=POL-222", headers=headers
    ).json()["total"] == 1
    assert client.get(
        f"{WARRANTIES}?status=expired", headers=headers
    ).json()["total"] == 0
    assert client.get(
        f"{WARRANTIES}?search=acme", headers=other_headers
    ).json()["total"] == 0

    # Conversations: title search and pagination.
    first_conversation = client.post(
        CONVERSATIONS, json={"title": "AC not cooling"}, headers=headers
    ).json()
    client.post(CONVERSATIONS, json={"title": "Washer leak"}, headers=headers)
    washer = client.get(f"{CONVERSATIONS}?search=washer", headers=headers).json()
    assert washer["total"] == 1
    assert washer["items"][0]["title"] == "Washer leak"
    assert client.get(f"{CONVERSATIONS}?search=cooling", headers=headers).json()[
        "total"
    ] == 1
    assert client.get(f"{CONVERSATIONS}?search=washer", headers=other_headers).json()[
        "total"
    ] == 0
    conversation_page = client.get(
        f"{CONVERSATIONS}?page=1&page_size=1", headers=headers
    ).json()
    assert conversation_page["total"] == 2
    assert len(conversation_page["items"]) == 1
    assert first_conversation["id"]

    # Notifications: generation plus search, type, and unread filters.
    generated = client.post(f"{NOTIFICATIONS}/generate", headers=headers)
    assert generated.status_code == 200, generated.text
    assert generated.json()["created"] == 3
    gasket_notifications = client.get(
        f"{NOTIFICATIONS}?search=gasket", headers=headers
    ).json()
    assert gasket_notifications["total"] == 1
    assert gasket_notifications["items"][0]["source_type"] == "maintenance_task"
    warranty_notifications = client.get(
        f"{NOTIFICATIONS}?type=warranty_expiry", headers=headers
    ).json()
    assert warranty_notifications["total"] == 1
    assert warranty_notifications["items"][0]["type"] == "warranty_expiry"
    assert client.get(f"{NOTIFICATIONS}?unread=true", headers=headers).json()[
        "total"
    ] == 3
    assert client.get(f"{NOTIFICATIONS}?unread=false", headers=headers).json()[
        "total"
    ] == 0
    target = gasket_notifications["items"][0]["id"]
    assert client.post(f"{NOTIFICATIONS}/{target}/read", headers=headers).status_code == 200
    assert client.get(f"{NOTIFICATIONS}?unread=true", headers=headers).json()[
        "total"
    ] == 2
    assert client.get(f"{NOTIFICATIONS}?unread=false", headers=headers).json()[
        "total"
    ] == 1
    assert client.get(
        f"{NOTIFICATIONS}?unread=true&type=maintenance_due", headers=headers
    ).json()["total"] == 1
    assert client.get(f"{NOTIFICATIONS}?search=gasket", headers=other_headers).json()[
        "total"
    ] == 0
    assert client.get(f"{NOTIFICATIONS}?type=bogus", headers=headers).status_code == 422


def test_admin_feedback_search_and_review_note_parity(api) -> None:
    client, store, provider = api
    owner = _register(client)
    admin = _register(client)
    _promote_admin(store, admin["id"])
    headers = owner["headers"]
    admin_headers = admin["headers"]

    appliance = _appliance(client, headers)
    first_diagnosis = _diagnosis(
        client, headers, appliance_id=appliance["id"], symptoms="AC warm air."
    )
    second_diagnosis = _diagnosis(
        client, headers, appliance_id=appliance["id"], symptoms="Fridge noise."
    )
    first_feedback = client.post(
        f"{DIAGNOSES}/{first_diagnosis['id']}/feedback",
        json={
            "helpful": True,
            "corrected_category": "refrigerator",
            "note": "The technician advice was helpful.",
        },
        headers=headers,
    )
    assert first_feedback.status_code == 201, first_feedback.text
    second_feedback = client.post(
        f"{DIAGNOSES}/{second_diagnosis['id']}/feedback",
        json={"helpful": False, "note": "Wrong category suggested."},
        headers=headers,
    )
    assert second_feedback.status_code == 201
    first_id = first_feedback.json()["id"]

    assert client.get(f"{ADMIN}/feedback", headers=headers).status_code == 403
    helpful = client.get(
        f"{ADMIN}/feedback?search=helpful", headers=admin_headers
    ).json()
    assert helpful["total"] == 1
    assert helpful["items"][0]["id"] == first_id
    owner_only = client.get(
        f"{ADMIN}/feedback?search=wrong", headers=admin_headers
    ).json()
    assert owner_only["total"] == 1
    assert owner_only["items"][0]["id"] == second_feedback.json()["id"]

    reviewed = client.post(
        f"{ADMIN}/feedback/{first_id}/review",
        json={"decision": "approved", "note": "Confirmed by support"},
        headers=admin_headers,
    )
    assert reviewed.status_code == 200, reviewed.text
    # Review notes are indexed for search after review on both backends.
    by_review_note = client.get(
        f"{ADMIN}/feedback?search=support", headers=admin_headers
    ).json()
    assert by_review_note["total"] == 1
    assert by_review_note["items"][0]["id"] == first_id
    approved = client.get(
        f"{ADMIN}/feedback?review_status=approved", headers=admin_headers
    ).json()
    assert approved["total"] == 1
    pending = client.get(
        f"{ADMIN}/feedback?review_status=pending", headers=admin_headers
    ).json()
    assert pending["total"] == 1
    assert pending["items"][0]["id"] == second_feedback.json()["id"]
    combined = client.get(
        f"{ADMIN}/feedback?search=helpful&review_status=rejected",
        headers=admin_headers,
    ).json()
    assert combined["total"] == 0


def test_maintenance_templates_and_snooze(api) -> None:
    client, store, _provider = api
    owner = _register(client)
    other = _register(client)
    headers = owner["headers"]

    assert client.get(f"{MAINTENANCE}/templates").status_code == 401
    all_templates = client.get(f"{MAINTENANCE}/templates", headers=headers)
    assert all_templates.status_code == 200
    items = all_templates.json()["items"]
    assert len(items) >= 5
    assert {item["category"] for item in items} >= {
        "air_conditioner",
        "refrigerator",
        "washing_machine",
        "electronics",
        "other",
    }
    for item in items:
        assert item["title"] and item["description"]
        assert item["default_offset_days"] >= 0
    filtered = client.get(
        f"{MAINTENANCE}/templates?category=refrigerator", headers=headers
    ).json()["items"]
    assert filtered and all(item["category"] == "refrigerator" for item in filtered)
    assert client.get(
        f"{MAINTENANCE}/templates?category=spaceship", headers=headers
    ).status_code == 422

    task = _task(client, headers, title="Snooze me", due_date=_days(0))
    today = datetime.now(timezone.utc).date()
    snoozed = client.post(
        f"{MAINTENANCE}/{task['id']}/snooze", json={}, headers=headers
    )
    assert snoozed.status_code == 200, snoozed.text
    body = snoozed.json()
    assert body["status"] == "pending"
    assert body["due_date"] == (today + timedelta(days=7)).isoformat()
    assert body["recurrence"] == "none"

    explicit_date = (today + timedelta(days=14)).isoformat()
    rescheduled = client.post(
        f"{MAINTENANCE}/{task['id']}/snooze",
        json={"due_date": explicit_date},
        headers=headers,
    )
    assert rescheduled.status_code == 200
    assert rescheduled.json()["due_date"] == explicit_date

    past = client.post(
        f"{MAINTENANCE}/{task['id']}/snooze",
        json={"due_date": (today - timedelta(days=1)).isoformat()},
        headers=headers,
    )
    assert past.status_code == 422
    unknown = client.post(
        f"{MAINTENANCE}/{ObjectId()}/snooze", json={}, headers=headers
    )
    assert unknown.status_code == 404
    foreign = client.post(
        f"{MAINTENANCE}/{task['id']}/snooze", json={}, headers=other["headers"]
    )
    assert foreign.status_code == 404

    completed = client.post(f"{MAINTENANCE}/{task['id']}/complete", headers=headers)
    assert completed.status_code == 200
    completed_snooze = client.post(
        f"{MAINTENANCE}/{task['id']}/snooze", json={}, headers=headers
    )
    assert completed_snooze.status_code == 409

    skipped_task = _task(client, headers, title="Skip me", due_date=_days(1))
    assert (
        client.put(
            f"{MAINTENANCE}/{skipped_task['id']}",
            json={"status": "skipped"},
            headers=headers,
        ).status_code
        == 200
    )
    skipped_snooze = client.post(
        f"{MAINTENANCE}/{skipped_task['id']}/snooze", json={}, headers=headers
    )
    assert skipped_snooze.status_code == 409


def test_recurring_next_occurrence_spawn_is_idempotent(api) -> None:
    client, store, _provider = api
    owner = _register(client)
    headers = owner["headers"]
    owner_id = ObjectId(owner["id"])

    created = _task(
        client,
        headers,
        title="Monthly filter",
        due_date="2026-01-31",
        recurrence="monthly",
    )
    task_id = ObjectId(created["id"])
    completed = client.post(f"{MAINTENANCE}/{created['id']}/complete", headers=headers)
    assert completed.status_code == 200, completed.text
    listed = client.get(f"{MAINTENANCE}", headers=headers).json()
    assert listed["total"] == 2
    child = next(item for item in listed["items"] if item["status"] == "pending")
    assert child["due_date"] == "2026-02-28"
    child_id = ObjectId(child["id"])
    expected_id = _deterministic_occurrence_id(
        owner_id, task_id, date(2026, 2, 28), "monthly"
    )
    assert child_id == expected_id

    if _is_firestore(store):
        repo = FirestoreMaintenanceRepository(store)
        path = f"users/{owner['id']}/maintenance_tasks"
        store.update(path, created["id"], {"next_task_id": None})
    else:
        repo = MaintenanceRepository(store)
        store["maintenance_tasks"].update_one(
            {"_id": task_id}, {"$unset": {"next_task_id": ""}}
        )

    # Simulate a retry after the child was created but before the parent link
    # was stored: deterministic ids return/keep the same single child.
    parent = repo.get_by_id(owner_id, task_id)
    assert parent is not None
    result = _maybe_spawn_next_occurrence(repo, owner_id, parent)
    assert result is not None
    tasks = client.get(f"{MAINTENANCE}", headers=headers).json()
    assert tasks["total"] == 2
    pending = [item for item in tasks["items"] if item["status"] == "pending"]
    assert [item["id"] for item in pending] == [str(expected_id)]
    stored_child = repo.get_by_id(owner_id, child_id)
    assert stored_child is not None
    assert str(stored_child["spawned_from_task_id"]) == str(task_id)


def test_conversation_appliance_context_and_message_roles(api) -> None:
    client, store, provider = api
    owner = _register(client)
    other = _register(client)
    headers = owner["headers"]

    appliance = _appliance(
        client,
        headers,
        name="Living Room AC",
        category="air_conditioner",
        brand="ExampleBrand",
        model="EX-1200",
    )
    assert (
        client.post(
            CONVERSATIONS, json={"appliance_id": "not-an-object-id"}, headers=headers
        ).status_code
        == 404
    )
    assert (
        client.post(
            CONVERSATIONS,
            json={"appliance_id": str(ObjectId())},
            headers=headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            CONVERSATIONS,
            json={"appliance_id": appliance["id"]},
            headers=other["headers"],
        ).status_code
        == 404
    )

    created = client.post(
        CONVERSATIONS, json={"appliance_id": appliance["id"]}, headers=headers
    )
    assert created.status_code == 201, created.text
    conversation = created.json()
    assert conversation["title"] == "Troubleshooting session"
    assert conversation["category"] == "air_conditioner"
    assert conversation["appliance_id"] == appliance["id"]

    exchange = client.post(
        f"{CONVERSATIONS}/{conversation['id']}/exchange",
        json={"content": "The AC blows warm air and rattles."},
        headers=headers,
    )
    assert exchange.status_code == 201, exchange.text
    body = exchange.json()
    expected_snapshot = {
        "name": "Living Room AC",
        "category": "air_conditioner",
        "brand": "ExampleBrand",
        "model": "EX-1200",
    }
    assert provider.calls[-1]["appliance_context"] == expected_snapshot
    assert provider.calls[-1]["category"] == "air_conditioner"
    assert body["diagnosis"]["appliance_id"] == appliance["id"]
    assert body["diagnosis"]["appliance_snapshot"] == expected_snapshot

    # The public message endpoint only accepts user-role entries.
    for bad_role in ("assistant", "system", "tool"):
        rejected = client.post(
            f"{CONVERSATIONS}/{conversation['id']}/messages",
            json={"role": bad_role, "content": "Fabricated message"},
            headers=headers,
        )
        assert rejected.status_code == 422
    accepted = client.post(
        f"{CONVERSATIONS}/{conversation['id']}/messages",
        json={"role": "user", "content": "What should I check first?"},
        headers=headers,
    )
    assert accepted.status_code == 201

    # Inject untrusted/unvalidated assistant history directly into storage.
    if _is_firestore(store):
        messages_path = (
            f"users/{owner['id']}/conversations/{conversation['id']}/messages"
        )
        store.set(
            messages_path,
            "untrusted-assistant",
            {
                "owner_id": owner["id"],
                "role": "assistant",
                "content": "UNTRUSTED_INSTRUCTION_ONE",
                "ai_generated": False,
                "created_at": utcnow(),
            },
        )
        store.set(
            messages_path,
            "invalid-advice-assistant",
            {
                "owner_id": owner["id"],
                "role": "assistant",
                "content": "UNTRUSTED_INSTRUCTION_TWO",
                "ai_generated": True,
                "ai_response": {"summary": "missing required fields"},
                "created_at": utcnow(),
            },
        )
    else:
        store["conversations"].update_one(
            {"_id": ObjectId(conversation["id"])},
            {
                "$push": {
                    "messages": {
                        "$each": [
                            {
                                "_id": ObjectId(),
                                "role": "assistant",
                                "content": "UNTRUSTED_INSTRUCTION_ONE",
                                "ai_generated": False,
                                "created_at": utcnow(),
                            },
                            {
                                "_id": ObjectId(),
                                "role": "assistant",
                                "content": "UNTRUSTED_INSTRUCTION_TWO",
                                "ai_generated": True,
                                "ai_response": {"summary": "missing required fields"},
                                "created_at": utcnow(),
                            },
                        ]
                    }
                },
                "$inc": {"message_count": 2},
            },
        )

    follow_up = client.post(
        f"{CONVERSATIONS}/{conversation['id']}/exchange",
        json={"content": "It is still warm."},
        headers=headers,
    )
    assert follow_up.status_code == 201, follow_up.text
    prompt = provider.calls[-1]["symptoms"]
    assert "UNTRUSTED_INSTRUCTION_ONE" not in prompt
    assert "UNTRUSTED_INSTRUCTION_TWO" not in prompt
    assert "Restricted airflow is a likely contributor." in prompt
    assert "The AC blows warm air and rattles." in prompt
    assert "It is still warm." in prompt

    listed = client.get(f"{CONVERSATIONS}?search=session", headers=headers).json()
    assert listed["total"] == 1
    assert listed["items"][0]["appliance_id"] == appliance["id"]


def test_unread_count_is_read_only_and_daily_generation_is_throttled(api) -> None:
    client, store, _provider = api
    owner = _register(client)
    other = _register(client)
    headers = owner["headers"]
    _task(client, headers, title="Due soon task", due_date=_days(2))

    # Unread count must never generate reminders or create a claim.
    unread = client.get(f"{NOTIFICATIONS}/unread-count", headers=headers)
    assert unread.status_code == 200
    assert unread.json() == {"unread_count": 0}
    assert client.get(NOTIFICATIONS, headers=headers).json()["total"] == 1

    today = datetime.now(timezone.utc).date().isoformat()
    if _is_firestore(store):
        claims = store.documents("reminder_generation_claims")
    else:
        claims = list(store["reminder_generation_claims"].find({}))
    assert len(claims) == 1
    assert claims[0]["day"] == today
    assert str(claims[0]["owner_id"]) == owner["id"]

    # A new eligible task added after today's generation is not scanned until
    # the next UTC day; explicit generate also reports zero new reminders.
    _task(client, headers, title="Added later today", due_date=_days(1))
    assert client.get(NOTIFICATIONS, headers=headers).json()["total"] == 1
    assert client.post(f"{NOTIFICATIONS}/generate", headers=headers).json() == {
        "created": 0,
        "unread_count": 1,
    }
    assert client.get(NOTIFICATIONS, headers=headers).json()["total"] == 1
    assert client.get(f"{NOTIFICATIONS}/unread-count", headers=headers).json() == {
        "unread_count": 1
    }

    # Claims are per owner: another owner still generates independently.
    _task(client, other["headers"], title="Other owner task", due_date=_days(1))
    assert client.get(NOTIFICATIONS, headers=other["headers"]).json()["total"] == 1
    assert client.get(f"{NOTIFICATIONS}/unread-count", headers=other["headers"]).json() == {
        "unread_count": 1
    }


def test_failed_generation_releases_claim_for_retry(monkeypatch) -> None:
    db = mongomock.MongoClient()["fixquest_ai_test"]
    ensure_indexes(db)
    owner_id = ObjectId()
    notification_repo = NotificationRepository(db)
    maintenance_repo = MaintenanceRepository(db)
    warranty_repo = WarrantyRepository(db)
    appliance_repo = ApplianceRepository(db)

    due = datetime.combine(
        datetime.now(timezone.utc).date() + timedelta(days=2),
        datetime.min.time(),
        tzinfo=timezone.utc,
    )
    maintenance_repo.create(
        owner_id,
        {
            "title": "Retry reminder task",
            "description": None,
            "category": None,
            "appliance_id": None,
            "due_date": due,
            "recurrence": "none",
            "status": "pending",
            "completed_at": None,
        },
    )

    attempts = {"count": 0}
    original = NotificationRepository.create_if_absent

    def flaky_create(self, owner, data):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise RuntimeError("simulated write failure")
        return original(self, owner, data)

    monkeypatch.setattr(NotificationRepository, "create_if_absent", flaky_create)

    with pytest.raises(RuntimeError):
        generate_reminders(
            notification_repo,
            maintenance_repo,
            warranty_repo,
            appliance_repo,
            owner_id,
        )
    # Nothing persisted and the daily claim was released for a retry.
    assert db["notifications"].count_documents({"owner_id": owner_id}) == 0
    assert db["reminder_generation_claims"].count_documents({"owner_id": owner_id}) == 0

    created = generate_reminders(
        notification_repo,
        maintenance_repo,
        warranty_repo,
        appliance_repo,
        owner_id,
    )
    assert created == 1
    assert db["notifications"].count_documents({"owner_id": owner_id}) == 1
    assert db["reminder_generation_claims"].count_documents({"owner_id": owner_id}) == 1
    # A second run the same day is still throttled.
    assert (
        generate_reminders(
            notification_repo,
            maintenance_repo,
            warranty_repo,
            appliance_repo,
            owner_id,
        )
        == 0
    )


def test_firestore_generation_claim_release_and_failure_retry(monkeypatch) -> None:
    backend = FakeFirestoreBackend()
    owner_id = ObjectId()
    repo = FirestoreNotificationRepository(backend)
    day = datetime.now(timezone.utc).date().isoformat()
    assert repo.claim_daily_generation(owner_id, day) is True
    assert repo.claim_daily_generation(owner_id, day) is False
    assert len(backend.documents("reminder_generation_claims")) == 1
    repo.release_daily_generation(owner_id, day)
    assert backend.documents("reminder_generation_claims") == []
    assert repo.claim_daily_generation(owner_id, day) is True

    # Service retry: a failed write releases the claim so a later run recovers.
    other_owner = ObjectId()
    maintenance_repo = FirestoreMaintenanceRepository(backend)
    maintenance_repo.create(
        other_owner,
        {
            "title": "FS retry task",
            "description": None,
            "category": None,
            "appliance_id": None,
            "due_date": datetime.combine(
                datetime.now(timezone.utc).date() + timedelta(days=2),
                datetime.min.time(),
                tzinfo=timezone.utc,
            ),
            "recurrence": "none",
            "status": "pending",
            "completed_at": None,
        },
    )

    from app.repositories.firestore_repositories import (
        FirestoreApplianceRepository,
        FirestoreWarrantyRepository,
    )

    attempts = {"count": 0}
    original = FirestoreNotificationRepository.create_if_absent

    def flaky_create(self, owner, data):
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise RuntimeError("simulated firestore write failure")
        return original(self, owner, data)

    monkeypatch.setattr(
        FirestoreNotificationRepository, "create_if_absent", flaky_create
    )
    with pytest.raises(RuntimeError):
        generate_reminders(
            repo,
            maintenance_repo,
            FirestoreWarrantyRepository(backend),
            FirestoreApplianceRepository(backend),
            other_owner,
        )
    assert backend.documents(f"users/{other_owner}/notifications") == []
    assert not [
        doc
        for doc in backend.documents("reminder_generation_claims")
        if doc["owner_id"] == str(other_owner)
    ]

    created = generate_reminders(
        repo,
        maintenance_repo,
        FirestoreWarrantyRepository(backend),
        FirestoreApplianceRepository(backend),
        other_owner,
    )
    assert created == 1
    assert len(backend.documents(f"users/{other_owner}/notifications")) == 1
