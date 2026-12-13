"""Technician directory: public visibility, admin protection, demo labeling."""

from __future__ import annotations

from bson import ObjectId
import mongomock
import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.main import app
from app.repositories.technicians import TechnicianRepository
from app.services.technician_service import seed_demo_technicians

PUBLIC = "/api/v1/technicians"
ADMIN = "/api/v1/admin/technicians"
EMAILS = iter(f"tech{i}@example.com" for i in range(1, 300))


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
    login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return {
        "body": response.json(),
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def _user_headers(client: TestClient) -> dict[str, str]:
    return _register(client)["headers"]


def _admin_headers(client: TestClient, db) -> dict[str, str]:
    registration = _register(client)
    db["users"].update_one(
        {"_id": ObjectId(registration["body"]["id"])}, {"$set": {"role": "admin"}}
    )
    # Re-login so the token reflects the promoted role; DB remains authoritative.
    email = registration["body"]["email"]
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": "ExamplePass123"}
    )
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def _payload(**overrides) -> dict:
    payload = {
        "name": "Example Appliance Services",
        "business_name": "Example Services LLC",
        "service_categories": ["air_conditioner", "refrigerator"],
        "service_area": "Example City",
        "contact_phone": "+1-555-0100",
        "contact_email": "contact@example.com",
        "description": "Example directory entry.",
    }
    payload.update(overrides)
    return payload


def _create(client: TestClient, headers: dict[str, str], **overrides):
    return client.post(ADMIN, json=_payload(**overrides), headers=headers)


def test_public_read_requires_auth_and_writes_are_admin_only(client: TestClient, db) -> None:
    headers = _user_headers(client)
    admin = _admin_headers(client, db)

    assert client.get(PUBLIC).status_code == 401
    assert client.get(PUBLIC, headers=headers).status_code == 200
    assert client.post(ADMIN, json=_payload()).status_code == 401
    assert _create(client, headers).status_code == 403

    created = _create(client, admin)
    assert created.status_code == 201
    body = created.json()
    assert body["verification_status"] == "unverified"
    assert body["verified_at"] is None
    assert body["is_active"] is True
    assert body["is_demo"] is False
    assert body["demo_notice"] is None
    assert "created_by" not in body
    assert "seed_key" not in body
    for forbidden in ("rating", "price", "availability", "certification", "bookings"):
        assert forbidden not in body

    public = client.get(PUBLIC, headers=headers).json()
    assert public["total"] == 1
    assert public["items"][0]["id"] == body["id"]


def test_create_validation_and_verification_defaults(client: TestClient, db) -> None:
    admin = _admin_headers(client, db)

    assert _create(client, admin, name="").status_code == 422
    assert _create(client, admin, name="   ").status_code == 422
    assert _create(client, admin, name="x" * 121).status_code == 422
    assert _create(client, admin, service_area="").status_code == 422
    assert _create(client, admin, service_area="x" * 121).status_code == 422
    assert _create(client, admin, service_categories=[]).status_code == 422
    assert _create(client, admin, service_categories=["rocket"]).status_code == 422
    assert _create(client, admin, contact_email="not-an-email").status_code == 422
    assert _create(client, admin, contact_phone="x" * 41).status_code == 422
    assert _create(client, admin, description="x" * 2001).status_code == 422
    assert _create(client, admin, verification_status="certified").status_code == 422

    # Server-owned fields are not client-settable.
    for forbidden in (
        {"is_demo": True},
        {"is_active": False},
        {"created_by": str(ObjectId())},
        {"rating": 5},
        {"price": "100"},
        {"availability": "24/7"},
        {"archived_at": "2026-01-01T00:00:00Z"},
    ):
        assert _create(client, admin, **forbidden).status_code == 422

    verified = _create(client, admin, verification_status="verified")
    assert verified.status_code == 201
    assert verified.json()["verification_status"] == "verified"
    assert verified.json()["verified_at"].endswith("Z")


def test_public_visibility_admin_archive_and_republish(client: TestClient, db) -> None:
    user = _user_headers(client)
    admin = _admin_headers(client, db)
    first = _create(client, admin, name="Alpha Services").json()
    second = _create(client, admin, name="Beta Services").json()

    archived = client.post(f"{ADMIN}/{first['id']}/archive", headers=admin)
    assert archived.status_code == 200
    archived_body = archived.json()
    assert archived_body["is_active"] is False
    assert archived_body["archived_at"].endswith("Z")

    # Idempotent archive keeps the original timestamp.
    again = client.post(f"{ADMIN}/{first['id']}/archive", headers=admin).json()
    assert again["archived_at"] == archived_body["archived_at"]

    public = client.get(PUBLIC, headers=user).json()
    assert public["total"] == 1
    assert public["items"][0]["id"] == second["id"]
    assert client.get(f"{PUBLIC}/{first['id']}", headers=user).status_code == 404

    admin_all = client.get(ADMIN, headers=admin).json()
    assert admin_all["total"] == 2
    archived_only = client.get(f"{ADMIN}?is_active=false", headers=admin).json()
    assert archived_only["total"] == 1
    assert archived_only["items"][0]["id"] == first["id"]
    assert client.get(f"{ADMIN}/{first['id']}", headers=admin).status_code == 200

    # DELETE is a contract-compatible soft archive, never a hard delete.
    deleted = client.delete(f"{ADMIN}/{second['id']}", headers=admin)
    assert deleted.status_code == 200
    assert deleted.json()["is_active"] is False
    assert client.get(PUBLIC, headers=user).json()["total"] == 0
    assert db["technicians"].count_documents({}) == 2

    republished = client.put(
        f"{ADMIN}/{first['id']}", json={"is_active": True}, headers=admin
    )
    assert republished.status_code == 200
    assert republished.json()["is_active"] is True
    assert republished.json()["archived_at"] is None
    assert client.get(PUBLIC, headers=user).json()["total"] == 1


def test_update_fields_and_verification(client: TestClient, db) -> None:
    user = _user_headers(client)
    admin = _admin_headers(client, db)
    technician = _create(client, admin).json()
    url = f"{ADMIN}/{technician['id']}"

    updated = client.put(
        url,
        json={
            "name": "  Updated Services  ",
            "business_name": "  Updated LLC  ",
            "service_categories": ["washing_machine", "washing_machine", "electronics"],
            "service_area": "  Updated Area  ",
            "contact_phone": "  +1-555-0199  ",
            "contact_email": "updated@example.com",
            "description": "  Updated description.  ",
            "verification_status": "verified",
        },
        headers=admin,
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["name"] == "Updated Services"
    assert body["business_name"] == "Updated LLC"
    assert body["service_categories"] == ["washing_machine", "electronics"]
    assert body["service_area"] == "Updated Area"
    assert body["contact_phone"] == "+1-555-0199"
    assert body["contact_email"] == "updated@example.com"
    assert body["description"] == "Updated description."
    assert body["verification_status"] == "verified"
    assert body["verified_at"].endswith("Z")

    downgraded = client.put(
        url, json={"verification_status": "pending"}, headers=admin
    ).json()
    assert downgraded["verification_status"] == "pending"
    assert downgraded["verified_at"] is None

    cleared = client.put(
        url,
        json={
            "business_name": None,
            "contact_phone": None,
            "contact_email": None,
            "description": None,
        },
        headers=admin,
    ).json()
    assert cleared["business_name"] is None
    assert cleared["contact_phone"] is None
    assert cleared["contact_email"] is None
    assert cleared["description"] is None

    assert client.put(url, json={}, headers=admin).status_code == 422
    for field in ("name", "service_categories", "service_area", "verification_status", "is_active"):
        assert client.put(url, json={field: None}, headers=admin).status_code == 422
    assert client.put(url, json={"service_categories": []}, headers=admin).status_code == 422
    assert client.put(url, json={"is_demo": True}, headers=admin).status_code == 422
    assert client.put(url, json={"archived_at": None}, headers=admin).status_code == 422
    assert client.put(url, json={"unknown": 1}, headers=admin).status_code == 422
    assert client.put(url, json={"name": "Hijack"}, headers=user).status_code == 403
    assert client.put(url, json={"name": "Hijack"}).status_code == 401


def test_public_filters_pagination_and_ordering(client: TestClient, db) -> None:
    user = _user_headers(client)
    admin = _admin_headers(client, db)
    _create(client, admin, name="Zulu Air", service_categories=["air_conditioner"], service_area="North Zone")
    _create(client, admin, name="Alpha Fridge", service_categories=["refrigerator"], service_area="South Zone")
    _create(client, admin, name="Mike Wash", service_categories=["washing_machine"], service_area="North Zone")

    listing = client.get(PUBLIC, headers=user).json()
    assert listing["total"] == 3
    assert [item["name"] for item in listing["items"]] == [
        "Alpha Fridge",
        "Mike Wash",
        "Zulu Air",
    ]

    page = client.get(f"{PUBLIC}?page=2&page_size=2", headers=user).json()
    assert page["total"] == 3
    assert page["total_pages"] == 2
    assert len(page["items"]) == 1

    air = client.get(f"{PUBLIC}?category=air_conditioner", headers=user).json()
    assert air["total"] == 1
    assert air["items"][0]["name"] == "Zulu Air"

    north = client.get(f"{PUBLIC}?service_area=north", headers=user).json()
    assert north["total"] == 2

    assert client.get(f"{PUBLIC}?category=rocket", headers=user).status_code == 422


def test_demo_seed_entries_are_labeled_fictional(client: TestClient, db) -> None:
    user = _user_headers(client)
    repo = TechnicianRepository(db)

    first = seed_demo_technicians(repo)
    second = seed_demo_technicians(repo)
    assert len(first) == 3
    assert len(second) == 3
    assert db["technicians"].count_documents({}) == 3

    for document in db["technicians"].find({}):
        assert document["is_demo"] is True
        assert document["verification_status"] == "unverified"
        assert document["verified_at"] is None
        assert document["created_by"] is None
        assert "Fictional" in document["name"]
        assert "Fictional" in document["description"]

    public = client.get(PUBLIC, headers=user).json()
    assert public["total"] == 3
    for item in public["items"]:
        assert item["is_demo"] is True
        assert "Fictional" in item["demo_notice"]
        assert item["verification_status"] == "unverified"
        for forbidden in ("rating", "price", "availability", "certification"):
            assert forbidden not in item

    # Demo entries are visible publicly but cannot be fabricated via the API.
    admin = _admin_headers(client, db)
    assert _create(client, admin, is_demo=True).status_code == 422
