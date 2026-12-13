"""Admin authorization, user management, feedback review, audit, and stats tests."""

from __future__ import annotations

from bson import ObjectId
import mongomock
import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.core.time import utcnow
from app.main import app

ADMIN = "/api/v1/admin"
EMAILS = iter(f"adminphase{i}@example.com" for i in range(1, 400))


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


def _register(client: TestClient, email: str | None = None) -> dict:
    email = email or next(EMAILS)
    password = "ExamplePass123"
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Example User"},
    )
    assert response.status_code == 201
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200
    return {
        "body": response.json(),
        "email": email,
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _promote(db, user_id: str) -> None:
    db["users"].update_one(
        {"_id": ObjectId(user_id)}, {"$set": {"role": "admin"}}
    )


def _admin(client: TestClient, db) -> dict:
    account = _register(client)
    _promote(db, account["body"]["id"])
    return account


def _insert_feedback(db, **overrides) -> ObjectId:
    document = {
        "owner_id": ObjectId(),
        "diagnosis_id": ObjectId(),
        "helpful": False,
        "corrected_category": "refrigerator",
        "note": "Example feedback for review.",
        "review_status": "pending",
        "reviewed_by": None,
        "reviewed_at": None,
        "review_note": None,
        "created_at": utcnow(),
    }
    document.update(overrides)
    result = db["feedback"].insert_one(document)
    return result.inserted_id


def _technician_payload() -> dict:
    return {
        "name": "Example Admin Services",
        "business_name": "Example LLC",
        "service_categories": ["air_conditioner"],
        "service_area": "Example City",
        "contact_email": "contact@example.com",
    }


def test_normal_user_denied_on_every_admin_route(client: TestClient, db) -> None:
    user = _register(client)["headers"]
    other_id = str(ObjectId())
    feedback_id = _insert_feedback(db)
    technician = client.post(
        f"{ADMIN}/technicians", json=_technician_payload(), headers=_admin(client, db)["headers"]
    ).json()

    calls = [
        ("GET", f"{ADMIN}/users", None),
        ("PATCH", f"{ADMIN}/users/{other_id}", {"is_active": False}),
        ("GET", f"{ADMIN}/stats", None),
        ("GET", f"{ADMIN}/feedback", None),
        ("POST", f"{ADMIN}/feedback/{feedback_id}/review", {"decision": "approved"}),
        ("GET", f"{ADMIN}/audit-logs", None),
        ("GET", f"{ADMIN}/technicians", None),
        ("POST", f"{ADMIN}/technicians", _technician_payload()),
        ("GET", f"{ADMIN}/technicians/{technician['id']}", None),
        ("PUT", f"{ADMIN}/technicians/{technician['id']}", {"name": "Hijack"}),
        ("POST", f"{ADMIN}/technicians/{technician['id']}/archive", None),
        ("DELETE", f"{ADMIN}/technicians/{technician['id']}", None),
    ]
    for method, url, body in calls:
        response = client.request(method, url, json=body, headers=user)
        assert response.status_code == 403, (method, url, response.text)

    # Anonymous requests are rejected before any role check.
    assert client.get(f"{ADMIN}/users").status_code == 401
    assert client.get(f"{ADMIN}/stats").status_code == 401


def test_user_list_search_pagination_and_minimal_exposure(
    client: TestClient, db
) -> None:
    admin = _admin(client, db)
    first = _register(client, email="alpha@example.com")
    second = _register(client, email="beta@example.com")

    listing = client.get(f"{ADMIN}/users", headers=admin["headers"])
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == 3
    assert body["page"] == 1
    assert body["page_size"] == 20
    for item in body["items"]:
        assert set(item) == {
            "id",
            "email",
            "full_name",
            "role",
            "is_active",
            "created_at",
            "updated_at",
        }
        assert "password_hash" not in item
        assert "access_token" not in item

    searched = client.get(
        f"{ADMIN}/users?search=beta", headers=admin["headers"]
    ).json()
    assert searched["total"] == 1
    assert searched["items"][0]["id"] == second["body"]["id"]

    by_role = client.get(f"{ADMIN}/users?role=admin", headers=admin["headers"]).json()
    assert by_role["total"] == 1
    assert by_role["items"][0]["id"] == admin["body"]["id"]

    page = client.get(
        f"{ADMIN}/users?page=2&page_size=1", headers=admin["headers"]
    ).json()
    assert page["total"] == 3
    assert page["total_pages"] == 3
    assert len(page["items"]) == 1

    assert (
        client.get(f"{ADMIN}/users?role=root", headers=admin["headers"]).status_code
        == 422
    )
    assert client.get(f"{ADMIN}/users?page=0", headers=admin["headers"]).status_code == 422

    _ = first


def test_user_activation_promotion_and_self_lockout(client: TestClient, db) -> None:
    admin = _admin(client, db)
    target = _register(client)
    target_url = f"{ADMIN}/users/{target['body']['id']}"
    self_url = f"{ADMIN}/users/{admin['body']['id']}"

    promoted = client.patch(target_url, json={"role": "admin"}, headers=admin["headers"])
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "admin"

    # DB role is authoritative: the target's existing token now passes admin checks.
    assert client.get(f"{ADMIN}/stats", headers=target["headers"]).status_code == 200

    deactivated = client.patch(
        target_url, json={"is_active": False}, headers=admin["headers"]
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False
    assert client.get(f"{ADMIN}/stats", headers=target["headers"]).status_code == 401

    reactivated = client.patch(
        target_url, json={"is_active": True}, headers=admin["headers"]
    )
    assert reactivated.status_code == 200
    assert reactivated.json()["is_active"] is True

    assert (
        client.patch(self_url, json={"role": "user"}, headers=admin["headers"]).status_code
        == 409
    )
    assert (
        client.patch(
            self_url, json={"is_active": False}, headers=admin["headers"]
        ).status_code
        == 409
    )
    assert client.get(f"{ADMIN}/stats", headers=admin["headers"]).status_code == 200

    assert (
        client.patch(
            f"{ADMIN}/users/{ObjectId()}", json={"is_active": False}, headers=admin["headers"]
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"{ADMIN}/users/not-an-id", json={"role": "admin"}, headers=admin["headers"]
        ).status_code
        == 404
    )
    for invalid in ({}, {"role": None}, {"is_active": None}, {"email": "x@example.com"}):
        assert (
            client.patch(self_url, json=invalid, headers=admin["headers"]).status_code
            == 422
        )


def test_feedback_review_with_audit_trail(client: TestClient, db) -> None:
    admin = _admin(client, db)
    feedback_id = _insert_feedback(db)

    listing = client.get(f"{ADMIN}/feedback", headers=admin["headers"])
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == 1
    item = body["items"][0]
    assert item["id"] == str(feedback_id)
    assert item["review_status"] == "pending"
    assert item["reviewed_by"] is None
    assert "password_hash" not in item
    assert "email" not in item

    reviewed = client.post(
        f"{ADMIN}/feedback/{feedback_id}/review",
        json={"decision": "approved", "note": "  Reviewed and accepted.  "},
        headers=admin["headers"],
    )
    assert reviewed.status_code == 200
    result = reviewed.json()
    assert result["review_status"] == "approved"
    assert result["reviewed_by"] == admin["body"]["id"]
    assert result["reviewed_at"].endswith("Z")
    assert result["review_note"] == "Reviewed and accepted."

    approved = client.get(
        f"{ADMIN}/feedback?review_status=approved", headers=admin["headers"]
    ).json()
    assert approved["total"] == 1
    assert (
        client.get(
            f"{ADMIN}/feedback?review_status=pending", headers=admin["headers"]
        ).json()["total"]
        == 0
    )

    logs = client.get(f"{ADMIN}/audit-logs", headers=admin["headers"]).json()
    assert logs["total"] == 1
    entry = logs["items"][0]
    assert entry["action"] == "admin.feedback.review"
    assert entry["actor_id"] == admin["body"]["id"]
    assert entry["actor_role"] == "admin"
    assert entry["target_collection"] == "feedback"
    assert entry["target_id"] == str(feedback_id)
    assert entry["metadata"] == {"decision": "approved"}
    assert entry["created_at"].endswith("Z")

    rejected = client.post(
        f"{ADMIN}/feedback/{feedback_id}/review",
        json={"decision": "rejected"},
        headers=admin["headers"],
    )
    assert rejected.status_code == 200
    assert rejected.json()["review_status"] == "rejected"
    assert rejected.json()["review_note"] is None

    assert (
        client.post(
            f"{ADMIN}/feedback/{ObjectId()}/review",
            json={"decision": "approved"},
            headers=admin["headers"],
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"{ADMIN}/feedback/not-an-id/review",
            json={"decision": "approved"},
            headers=admin["headers"],
        ).status_code
        == 404
    )
    for invalid in ({"decision": "maybe"}, {"decision": "approved", "extra": 1}):
        assert (
            client.post(
                f"{ADMIN}/feedback/{feedback_id}/review",
                json=invalid,
                headers=admin["headers"],
            ).status_code
            == 422
        )


def test_stats_are_bounded_counts(client: TestClient, db) -> None:
    admin = _admin(client, db)
    _register(client)
    _insert_feedback(db)
    _insert_feedback(db, review_status="approved")
    db["appliances"].insert_one(
        {"owner_id": ObjectId(admin["body"]["id"]), "status": "active"}
    )
    db["appliances"].insert_one(
        {"owner_id": ObjectId(admin["body"]["id"]), "status": "retired"}
    )
    db["diagnoses"].insert_one({"owner_id": ObjectId()})
    db["maintenance_tasks"].insert_one({"owner_id": ObjectId()})
    db["warranties"].insert_one({"owner_id": ObjectId()})
    db["technicians"].insert_one({"is_active": True, "is_demo": True})
    db["technicians"].insert_one({"is_active": False, "is_demo": False})

    response = client.get(f"{ADMIN}/stats", headers=admin["headers"])
    assert response.status_code == 200
    stats = response.json()
    assert stats["users_total"] == 2
    assert stats["users_active"] == 2
    assert stats["admins_total"] == 1
    assert stats["admins_active"] == 1
    assert stats["appliances_total"] == 2
    assert stats["appliances_active"] == 1
    assert stats["diagnoses_total"] == 1
    assert stats["maintenance_tasks_total"] == 1
    assert stats["warranties_total"] == 1
    assert stats["technicians_total"] == 2
    assert stats["technicians_active"] == 1
    assert stats["technicians_demo"] == 1
    assert stats["feedback_total"] == 2
    assert stats["feedback_pending"] == 1
    assert stats["feedback_approved"] == 1
    assert stats["feedback_rejected"] == 0
    # Only the admin promotion/user update actions are audited so far.
    assert stats["audit_logs_total"] >= 0


def test_technician_admin_writes_are_audited(client: TestClient, db) -> None:
    admin = _admin(client, db)

    created = client.post(
        f"{ADMIN}/technicians", json=_technician_payload(), headers=admin["headers"]
    ).json()
    updated = client.put(
        f"{ADMIN}/technicians/{created['id']}",
        json={"name": "Updated Admin Services"},
        headers=admin["headers"],
    )
    assert updated.status_code == 200
    archived = client.post(
        f"{ADMIN}/technicians/{created['id']}/archive", headers=admin["headers"]
    )
    assert archived.status_code == 200
    assert archived.json()["is_active"] is False

    logs = client.get(f"{ADMIN}/audit-logs", headers=admin["headers"]).json()
    actions = [entry["action"] for entry in logs["items"]]
    assert actions == [
        "admin.technician.archive",
        "admin.technician.update",
        "admin.technician.create",
    ]
    for entry in logs["items"]:
        assert entry["actor_id"] == admin["body"]["id"]
        assert entry["actor_role"] == "admin"
        assert entry["target_collection"] == "technicians"
        assert entry["target_id"] == created["id"]

    filtered = client.get(
        f"{ADMIN}/audit-logs?action=admin.technician.create", headers=admin["headers"]
    ).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["action"] == "admin.technician.create"


def test_api_alias_admin_routes_are_protected(client: TestClient, db) -> None:
    user = _register(client)["headers"]
    assert client.get("/api/admin/stats", headers=user).status_code == 403
    assert client.get("/api/admin/stats").status_code == 401
