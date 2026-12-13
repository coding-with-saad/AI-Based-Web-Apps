"""Appliance CRUD integration tests against an isolated in-memory DB."""

from __future__ import annotations

from datetime import date, timedelta

import mongomock
import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.main import app

BASE = "/api/v1/appliances"
EMAILS = iter(f"user{i}@example.com" for i in range(1, 100))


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
    register = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Example User"},
    )
    assert register.status_code == 201
    login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _payload(**overrides) -> dict:
    payload = {
        "name": "Living Room AC",
        "category": "air_conditioner",
        "brand": "ExampleBrand",
        "model": "EX-1200",
        "serial_number": "SN-DEMO-0001",
        "location": "Living Room",
        "purchase_date": "2025-06-15",
        "notes": "Example only",
    }
    payload.update(overrides)
    return payload


def _create(client: TestClient, headers: dict[str, str], **overrides):
    return client.post(BASE, json=_payload(**overrides), headers=headers)


def test_requires_authentication(client: TestClient) -> None:
    assert client.get(BASE).status_code == 401
    assert client.post(BASE, json=_payload()).status_code == 401


def test_create_and_read_detail(client: TestClient) -> None:
    headers = _auth_headers(client)
    created = _create(client, headers)
    assert created.status_code == 201
    body = created.json()
    assert body["name"] == "Living Room AC"
    assert body["category"] == "air_conditioner"
    assert body["status"] == "active"
    assert body["purchase_date"] == "2025-06-15"
    assert body["created_at"].endswith("Z")
    assert body["updated_at"].endswith("Z")
    assert "owner_id" not in body

    detail = client.get(f"{BASE}/{body['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["id"] == body["id"]


def test_invalid_and_unknown_ids_return_404(client: TestClient) -> None:
    headers = _auth_headers(client)
    assert client.get(f"{BASE}/not-an-id", headers=headers).status_code == 404
    assert client.put(f"{BASE}/not-an-id", json={"name": "X"}, headers=headers).status_code == 404
    assert client.delete(f"{BASE}/not-an-id", headers=headers).status_code == 404
    assert client.get(f"{BASE}/{ObjectId()}", headers=headers).status_code == 404


def test_cross_user_isolation(client: TestClient) -> None:
    owner = _auth_headers(client)
    intruder = _auth_headers(client)
    created = _create(client, owner).json()

    assert client.get(f"{BASE}/{created['id']}", headers=intruder).status_code == 404
    assert (
        client.put(f"{BASE}/{created['id']}", json={"name": "Hijack"}, headers=intruder).status_code
        == 404
    )
    assert client.delete(f"{BASE}/{created['id']}", headers=intruder).status_code == 404
    assert client.get(BASE, headers=intruder).json()["total"] == 0
    assert client.get(BASE, headers=owner).json()["total"] == 1


def test_partial_update_and_validation(client: TestClient) -> None:
    headers = _auth_headers(client)
    appliance_id = _create(client, headers).json()["id"]

    updated = client.put(
        f"{BASE}/{appliance_id}",
        json={"name": "Bedroom AC", "location": "Bedroom", "category": "electronics"},
        headers=headers,
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["name"] == "Bedroom AC"
    assert body["location"] == "Bedroom"
    assert body["category"] == "electronics"
    assert body["status"] == "active"

    assert client.put(f"{BASE}/{appliance_id}", json={}, headers=headers).status_code == 422
    assert client.put(f"{BASE}/{appliance_id}", json={"name": None}, headers=headers).status_code == 422
    assert (
        client.put(f"{BASE}/{appliance_id}", json={"category": "rocket"}, headers=headers).status_code
        == 422
    )
    assert (
        client.put(
            f"{BASE}/{appliance_id}",
            json={"purchase_date": str(date.today() + timedelta(days=1))},
            headers=headers,
        ).status_code
        == 422
    )


def test_create_validation(client: TestClient) -> None:
    headers = _auth_headers(client)
    assert client.post(BASE, json={"category": "air_conditioner"}, headers=headers).status_code == 422
    assert _create(client, headers, name="   ").status_code == 422
    assert _create(client, headers, category="rocket").status_code == 422
    assert _create(client, headers, purchase_date=str(date.today() + timedelta(days=1))).status_code == 422
    assert _create(client, headers, notes="x" * 2001).status_code == 422


def test_filters_search_and_pagination(client: TestClient) -> None:
    headers = _auth_headers(client)
    _create(client, headers, name="AC One", category="air_conditioner", brand="CoolBrand")
    _create(client, headers, name="Fridge One", category="refrigerator", brand="ColdBrand")
    _create(client, headers, name="Washer One", category="washing_machine", brand="CleanBrand")

    assert client.get(BASE, headers=headers).json()["total"] == 3

    ac_only = client.get(f"{BASE}?category=air_conditioner", headers=headers).json()
    assert ac_only["total"] == 1
    assert ac_only["items"][0]["name"] == "AC One"

    search = client.get(f"{BASE}?search=coldbrand", headers=headers).json()
    assert search["total"] == 1
    assert search["items"][0]["name"] == "Fridge One"

    page_one = client.get(f"{BASE}?page=1&page_size=2", headers=headers).json()
    assert page_one["total"] == 3
    assert page_one["total_pages"] == 2
    assert len(page_one["items"]) == 2

    page_two = client.get(f"{BASE}?page=2&page_size=2", headers=headers).json()
    assert len(page_two["items"]) == 1

    assert client.get(f"{BASE}?page_size=101", headers=headers).status_code == 422
    assert client.get(f"{BASE}?category=rocket", headers=headers).status_code == 422


def test_soft_delete_preserves_history(client: TestClient, db) -> None:
    headers = _auth_headers(client)
    appliance_id = _create(client, headers).json()["id"]

    deleted = client.delete(f"{BASE}/{appliance_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json() == {"id": appliance_id, "status": "retired"}

    # Still readable for history, not lost.
    detail = client.get(f"{BASE}/{appliance_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["status"] == "retired"

    # Hidden from the default (active) list, visible when filtering retired.
    assert client.get(BASE, headers=headers).json()["total"] == 0
    retired = client.get(f"{BASE}?status=retired", headers=headers).json()
    assert retired["total"] == 1
    assert retired["items"][0]["id"] == appliance_id

    # Document still exists in the DB (no hard delete).
    stored = db["appliances"].find_one({"_id": ObjectId(appliance_id)})
    assert stored is not None
    assert stored["status"] == "retired"

    # Repeat delete is idempotent.
    assert client.delete(f"{BASE}/{appliance_id}", headers=headers).status_code == 200


def test_update_status_filter(client: TestClient) -> None:
    headers = _auth_headers(client)
    appliance_id = _create(client, headers).json()["id"]

    retired = client.put(f"{BASE}/{appliance_id}", json={"status": "retired"}, headers=headers)
    assert retired.status_code == 200
    assert retired.json()["status"] == "retired"
    assert client.get(BASE, headers=headers).json()["total"] == 0
    assert client.get(f"{BASE}?status=retired", headers=headers).json()["total"] == 1
