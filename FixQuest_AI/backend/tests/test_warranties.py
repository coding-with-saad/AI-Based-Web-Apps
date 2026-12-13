"""Warranty CRUD, derived status, ownership, and document-metadata tests."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.main import app
from app.schemas.warranties import WarrantyStatus
from app.services.warranty_service import derive_status

BASE = "/api/v1/warranties"
APPLIANCES = "/api/v1/appliances"
EMAILS = iter(f"warranty{i}@example.com" for i in range(1, 300))


def _today() -> date:
    return datetime.now(timezone.utc).date()


def _iso(days: int) -> str:
    return (_today() + timedelta(days=days)).isoformat()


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
        json={"name": "Kitchen Fridge", "category": "refrigerator", "brand": "ExampleBrand"},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def _payload(**overrides) -> dict:
    payload = {
        "provider_name": "Example Warranty Co",
        "policy_number": "POL-DEMO-0001",
        "coverage_summary": "Covers parts and labor.",
        "starts_on": _iso(-30),
        "expires_on": _iso(180),
    }
    payload.update(overrides)
    return payload


def _create(client: TestClient, headers: dict[str, str], **overrides):
    return client.post(BASE, json=_payload(**overrides), headers=headers)


def test_requires_authentication(client: TestClient) -> None:
    assert client.get(BASE).status_code == 401
    assert client.post(BASE, json=_payload()).status_code == 401
    assert client.get(f"{BASE}/{ObjectId()}").status_code == 401
    assert client.put(f"{BASE}/{ObjectId()}", json={"provider_name": "x"}).status_code == 401
    assert client.delete(f"{BASE}/{ObjectId()}").status_code == 401


def test_create_active_warranty_with_snapshot_and_document(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)

    response = _create(
        client,
        headers,
        appliance_id=appliance["id"],
        provider_name="  Example Warranty Co  ",
        coverage_summary="  Covers parts and labor.  ",
        document={
            "file_name": "  policy.pdf  ",
            "content_type": "application/pdf",
            "size_bytes": 1024,
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert body["appliance_id"] == appliance["id"]
    assert body["appliance_snapshot"] == {
        "name": "Kitchen Fridge",
        "category": "refrigerator",
        "brand": "ExampleBrand",
        "model": None,
    }
    assert body["provider_name"] == "Example Warranty Co"
    assert body["coverage_summary"] == "Covers parts and labor."
    assert body["status"] == "active"
    assert body["days_until_expiry"] == 180
    assert body["document"] == {
        "file_name": "policy.pdf",
        "content_type": "application/pdf",
        "size_bytes": 1024,
    }
    assert body["document_upload_available"] is False
    assert "owner_id" not in body
    assert body["created_at"].endswith("Z")
    assert body["updated_at"].endswith("Z")

    stored = db["warranties"].find_one({"_id": ObjectId(body["id"])})
    assert stored is not None
    assert stored["owner_id"]
    assert stored["starts_on"].date() == _today() - timedelta(days=30)
    assert stored["expires_on"].date() == _today() + timedelta(days=180)
    assert stored["document_metadata"]["file_name"] == "policy.pdf"


def test_create_without_appliance_or_document(client: TestClient) -> None:
    headers = _auth_headers(client)
    response = _create(client, headers, appliance_id=None, document=None)
    assert response.status_code == 201
    body = response.json()
    assert body["appliance_id"] is None
    assert body["appliance_snapshot"] is None
    assert body["document"] is None


def test_create_validation(client: TestClient) -> None:
    headers = _auth_headers(client)
    assert _create(client, headers, provider_name="").status_code == 422
    assert _create(client, headers, provider_name="   ").status_code == 422
    assert _create(client, headers, provider_name="x" * 121).status_code == 422
    assert _create(client, headers, policy_number="x" * 121).status_code == 422
    assert _create(client, headers, coverage_summary="x" * 2001).status_code == 422
    assert _create(client, headers, starts_on="2026-06-10", expires_on="2026-06-09").status_code == 422
    assert _create(client, headers, starts_on="not-a-date").status_code == 422
    assert _create(client, headers, expires_on="2026-02-30").status_code == 422
    assert _create(client, headers, status="active").status_code == 422

    missing_start = _payload()
    missing_start.pop("starts_on")
    assert client.post(BASE, json=missing_start, headers=headers).status_code == 422
    missing_expiry = _payload()
    missing_expiry.pop("expires_on")
    assert client.post(BASE, json=missing_expiry, headers=headers).status_code == 422


def test_document_metadata_is_metadata_only(client: TestClient) -> None:
    headers = _auth_headers(client)
    assert _create(client, headers, document={"file_name": ""}).status_code == 422
    assert (
        _create(client, headers, document={"file_name": "policy.pdf", "size_bytes": -1}).status_code
        == 422
    )
    assert (
        _create(
            client,
            headers,
            document={"file_name": "policy.pdf", "size_bytes": 100 * 1024 * 1024 + 1},
        ).status_code
        == 422
    )
    # No file bytes/URLs/storage paths are accepted.
    for forbidden in (
        {"file_name": "policy.pdf", "content_base64": "ZmFrZQ=="},
        {"file_name": "policy.pdf", "url": "https://example.test/policy.pdf"},
        {"file_name": "policy.pdf", "storage_path": "/tmp/policy.pdf"},
    ):
        assert _create(client, headers, document=forbidden).status_code == 422
    assert _create(client, headers, document_url="https://example.test/p.pdf").status_code == 422
    assert _create(client, headers, file="ZmFrZQ==").status_code == 422


def test_appliance_ownership(client: TestClient) -> None:
    owner = _auth_headers(client)
    other = _auth_headers(client)
    foreign = _create_appliance(client, other)

    assert _create(client, owner, appliance_id="not-an-id").status_code == 404
    assert _create(client, owner, appliance_id=foreign["id"]).status_code == 404


def test_update_cannot_link_to_another_users_appliance(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    foreign = _create_appliance(client, intruder)
    warranty = _create(client, owner).json()
    url = f"{BASE}/{warranty['id']}"

    response = client.put(
        url, json={"appliance_id": foreign["id"]}, headers=owner
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"

    unchanged = client.get(url, headers=owner).json()
    assert unchanged["appliance_id"] is None
    assert unchanged["appliance_snapshot"] is None


@pytest.mark.parametrize(
    ("start_offset", "expiry_offset", "expected_status", "expected_days"),
    [
        (0, 0, "expiring_soon", 0),
        (-10, 0, "expiring_soon", 0),
        (-10, 30, "expiring_soon", 30),
        (-10, 31, "active", 31),
        (-10, 180, "active", 180),
        (-10, -1, "expired", -1),
        (1, 60, "not_started", 60),
        (0, 1, "expiring_soon", 1),
    ],
)
def test_derived_status_boundaries(
    client: TestClient,
    start_offset: int,
    expiry_offset: int,
    expected_status: str,
    expected_days: int,
) -> None:
    headers = _auth_headers(client)
    response = _create(
        client,
        headers,
        starts_on=_iso(start_offset),
        expires_on=_iso(expiry_offset),
    )
    assert response.status_code == 201
    body = response.json()
    assert body["status"] == expected_status
    assert body["days_until_expiry"] == expected_days


def test_derive_status_priority_with_explicit_dates() -> None:
    today = date(2026, 6, 15)
    assert (
        derive_status(date(2026, 7, 1), date(2026, 8, 1), today)
        == WarrantyStatus.NOT_STARTED
    )
    assert (
        derive_status(date(2026, 1, 1), date(2026, 6, 14), today)
        == WarrantyStatus.EXPIRED
    )
    assert (
        derive_status(date(2026, 1, 1), date(2026, 7, 15), today)
        == WarrantyStatus.EXPIRING_SOON
    )
    assert (
        derive_status(date(2026, 1, 1), date(2026, 7, 16), today)
        == WarrantyStatus.ACTIVE
    )


def test_list_pagination_filters_and_ordering(client: TestClient) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)
    far = _create(client, headers, expires_on=_iso(120)).json()
    soon = _create(client, headers, expires_on=_iso(10)).json()
    mid = _create(client, headers, expires_on=_iso(40)).json()
    linked = _create(client, headers, appliance_id=appliance["id"]).json()

    listing = client.get(BASE, headers=headers).json()
    assert listing["total"] == 4
    assert [item["id"] for item in listing["items"]][:3] == [
        soon["id"],
        mid["id"],
        far["id"],
    ]

    page = client.get(f"{BASE}?page=2&page_size=3", headers=headers).json()
    assert page["total"] == 4
    assert page["total_pages"] == 2
    assert len(page["items"]) == 1
    assert page["items"][0]["id"] == linked["id"]

    by_appliance = client.get(f"{BASE}?appliance_id={appliance['id']}", headers=headers).json()
    assert by_appliance["total"] == 1
    assert by_appliance["items"][0]["id"] == linked["id"]

    expiring = client.get(f"{BASE}?expiring_before={_iso(10)}", headers=headers).json()
    assert expiring["total"] == 1
    assert expiring["items"][0]["id"] == soon["id"]

    assert client.get(f"{BASE}?appliance_id=not-an-id", headers=headers).status_code == 422
    assert client.get(f"{BASE}?expiring_before=not-a-date", headers=headers).status_code == 422


def test_detail_and_cross_user_denied(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    warranty = _create(client, owner).json()

    assert client.get(f"{BASE}/{warranty['id']}", headers=owner).status_code == 200
    assert client.get(f"{BASE}/{warranty['id']}", headers=intruder).status_code == 404
    assert client.get(f"{BASE}/not-an-id", headers=owner).status_code == 404
    assert client.get(BASE, headers=intruder).json()["total"] == 0


def test_update_fields_dates_document_and_appliance(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    first = _create_appliance(client, owner)
    second = _create_appliance(client, owner)
    warranty = _create(client, owner, appliance_id=first["id"]).json()
    url = f"{BASE}/{warranty['id']}"

    updated = client.put(
        url,
        json={
            "provider_name": "  Updated Warranty Co  ",
            "coverage_summary": "  Updated coverage.  ",
            "expires_on": _iso(45),
            "document": {"file_name": "updated.pdf", "size_bytes": 2048},
        },
        headers=owner,
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["provider_name"] == "Updated Warranty Co"
    assert body["coverage_summary"] == "Updated coverage."
    assert body["expires_on"] == _iso(45)
    assert body["status"] == "active"
    assert body["document"]["file_name"] == "updated.pdf"

    relinked = client.put(url, json={"appliance_id": second["id"]}, headers=owner).json()
    assert relinked["appliance_id"] == second["id"]
    assert relinked["appliance_snapshot"]["name"] == "Kitchen Fridge"

    unlinked = client.put(url, json={"appliance_id": None}, headers=owner).json()
    assert unlinked["appliance_id"] is None
    assert unlinked["appliance_snapshot"] is None

    cleared = client.put(url, json={"document": None}, headers=owner).json()
    assert cleared["document"] is None

    assert client.put(url, json={"starts_on": _iso(100)}, headers=owner).status_code == 422
    assert client.put(url, json={}, headers=owner).status_code == 422
    assert client.put(url, json={"provider_name": None}, headers=owner).status_code == 422
    assert client.put(url, json={"starts_on": None}, headers=owner).status_code == 422
    assert client.put(url, json={"expires_on": None}, headers=owner).status_code == 422
    assert client.put(url, json={"status": "expired"}, headers=owner).status_code == 422
    assert client.put(url, json={"unknown": 1}, headers=owner).status_code == 422
    assert client.put(url, json={"provider_name": "Hijack"}, headers=intruder).status_code == 404


def test_update_date_range_uses_existing_values(client: TestClient) -> None:
    headers = _auth_headers(client)
    warranty = _create(
        client,
        headers,
        starts_on="2026-01-01",
        expires_on="2026-12-31",
    ).json()
    url = f"{BASE}/{warranty['id']}"

    assert client.put(url, json={"expires_on": "2025-12-31"}, headers=headers).status_code == 422
    assert (
        client.put(
            url, json={"starts_on": "2027-01-01"}, headers=headers
        ).status_code
        == 422
    )
    moved = client.put(
        url,
        json={"starts_on": "2027-01-01", "expires_on": "2027-12-31"},
        headers=headers,
    )
    assert moved.status_code == 200
    assert moved.json()["status"] == "not_started"


def test_snapshot_survives_appliance_soft_delete(client: TestClient) -> None:
    headers = _auth_headers(client)
    appliance = _create_appliance(client, headers)
    warranty = _create(client, headers, appliance_id=appliance["id"]).json()

    assert client.delete(f"{APPLIANCES}/{appliance['id']}", headers=headers).status_code == 200

    reopened = client.get(f"{BASE}/{warranty['id']}", headers=headers)
    assert reopened.status_code == 200
    assert reopened.json()["appliance_snapshot"]["name"] == "Kitchen Fridge"


def test_delete_is_owner_scoped_and_soft(client: TestClient, db) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    warranty = _create(client, owner).json()

    assert client.delete(f"{BASE}/{warranty['id']}", headers=intruder).status_code == 404
    assert db["warranties"].count_documents({}) == 1

    response = client.delete(f"{BASE}/{warranty['id']}", headers=owner)
    assert response.status_code == 204
    assert response.content == b""
    assert client.get(f"{BASE}/{warranty['id']}", headers=owner).status_code == 404
    assert client.get(BASE, headers=owner).json()["total"] == 0

    stored = db["warranties"].find_one({"_id": ObjectId(warranty["id"])})
    assert stored is not None
    assert stored.get("deleted_at") is not None
    assert client.delete(f"{BASE}/not-an-id", headers=owner).status_code == 404
