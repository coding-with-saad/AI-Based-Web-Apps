"""Migration tooling tests using mongomock and the in-memory fake backend."""

from __future__ import annotations

import importlib.util
import sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import mongomock

from fakes.firestore import FakeFirestoreBackend

BACKEND_ROOT = Path(__file__).resolve().parents[1]
SCRIPT = BACKEND_ROOT / "scripts" / "migrate_to_firestore.py"

_spec = importlib.util.spec_from_file_location("migrate_to_firestore", SCRIPT)
migrate = importlib.util.module_from_spec(_spec)
assert _spec and _spec.loader
sys.modules[_spec.name] = migrate
_spec.loader.exec_module(migrate)

NOW = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)


def _seed_source() -> mongomock.database.Database:
    db = mongomock.MongoClient()["fixquest_ai_test"]
    user_id = mongomock.ObjectId("64b000000000000000000001")
    other_id = mongomock.ObjectId("64b000000000000000000002")
    appliance_id = mongomock.ObjectId("64b000000000000000000010")
    diagnosis_id = mongomock.ObjectId("64b000000000000000000020")
    conversation_id = mongomock.ObjectId("64b000000000000000000030")

    db["users"].insert_many(
        [
            {
                "_id": user_id,
                "email": "owner@example.com",
                "full_name": "Owner",
                "role": "user",
                "is_active": True,
                "is_demo": False,
                "created_at": NOW,
                "updated_at": NOW,
            },
            {
                "_id": other_id,
                "email": "other@example.com",
                "full_name": "Other",
                "role": "user",
                "is_active": True,
                "created_at": NOW,
                "updated_at": NOW,
            },
        ]
    )
    db["auth_identities"].insert_one(
        {
            "_id": "firebase-uid-1",
            "user_id": user_id,
            "email": "owner@example.com",
            "provider": "password",
            "linked_at": NOW,
            "last_login_at": NOW,
        }
    )
    db["appliances"].insert_one(
        {
            "_id": appliance_id,
            "owner_id": user_id,
            "name": "AC",
            "category": "air_conditioner",
            "status": "active",
            "created_at": NOW,
            "updated_at": NOW,
        }
    )
    db["diagnoses"].insert_one(
        {
            "_id": diagnosis_id,
            "owner_id": user_id,
            "appliance_id": appliance_id,
            "category": "air_conditioner",
            "input_summary": "No cooling",
            "urgency": "low",
            "created_at": NOW,
        }
    )
    db["maintenance_tasks"].insert_one(
        {
            "_id": mongomock.ObjectId("64b000000000000000000040"),
            "owner_id": user_id,
            "appliance_id": appliance_id,
            "title": "Clean filter",
            "status": "pending",
            "due_date": NOW,
            "deleted_at": None,
            "created_at": NOW,
            "updated_at": NOW,
        }
    )
    db["warranties"].insert_one(
        {
            "_id": mongomock.ObjectId("64b000000000000000000050"),
            "owner_id": user_id,
            "appliance_id": appliance_id,
            "provider_name": "Provider",
            "starts_on": NOW,
            "expires_on": NOW,
            "deleted_at": None,
            "created_at": NOW,
            "updated_at": NOW,
        }
    )
    db["technicians"].insert_one(
        {
            "_id": mongomock.ObjectId("64b000000000000000000060"),
            "name": "Tech",
            "seed_key": "demo-tech-1",
            "is_active": True,
            "is_demo": True,
            "created_at": NOW,
            "updated_at": NOW,
        }
    )
    db["feedback"].insert_one(
        {
            "_id": mongomock.ObjectId("64b000000000000000000070"),
            "owner_id": user_id,
            "diagnosis_id": diagnosis_id,
            "helpful": True,
            "review_status": "pending",
            "created_at": NOW,
        }
    )
    db["audit_logs"].insert_one(
        {
            "_id": mongomock.ObjectId("64b000000000000000000080"),
            "actor_id": user_id,
            "action": "diagnosis_created",
            "created_at": NOW,
        }
    )
    db["conversations"].insert_one(
        {
            "_id": conversation_id,
            "owner_id": user_id,
            "title": "Session",
            "message_count": 1,
            "created_at": NOW,
            "updated_at": NOW,
            "messages": [
                {
                    "_id": mongomock.ObjectId("64b000000000000000000031"),
                    "role": "user",
                    "content": "Help",
                    "created_at": NOW,
                }
            ],
        }
    )
    return db


def _patch(monkeypatch, db, backend):
    monkeypatch.setattr(
        migrate,
        "get_settings",
        lambda: SimpleNamespace(
            mongodb_uri="mongodb://localhost:27017", firebase_configured=True
        ),
    )
    monkeypatch.setattr(migrate, "get_database", lambda: db)
    monkeypatch.setattr(
        migrate,
        "get_firebase_auth_service",
        lambda: SimpleNamespace(app=object()),
    )
    monkeypatch.setattr(
        migrate,
        "get_firestore_service",
        lambda: SimpleNamespace(backend=backend),
    )


def test_migration_writes_all_collections_and_is_idempotent(
    monkeypatch, capsys
) -> None:
    db = _seed_source()
    backend = FakeFirestoreBackend()
    _patch(monkeypatch, db, backend)

    assert migrate.run(apply=True, overwrite=False, report_path=None) == 0
    first = capsys.readouterr().out
    assert '"mode": "apply"' in first
    assert '"ok": true' in first

    assert backend.count("users") == 2
    assert backend.count("auth_identities") == 1
    assert backend.count("appliances", group=True) == 1
    assert backend.count("diagnoses", group=True) == 1
    assert backend.count("conversations", group=True) == 1
    assert backend.count("technicians") == 1
    assert backend.count("feedback") == 1
    assert backend.count("audit_logs") == 1
    assert backend.get("unique_keys", migrate._backup_key(
        "users_email", "owner@example.com"
    )) is not None

    owner = "64b000000000000000000001"
    messages = backend.query(
        f"users/{owner}/conversations/64b000000000000000000030/messages"
    )
    assert len(messages) == 1
    assert messages[0]["content"] == "Help"

    # Second run must not write anything and must report the source as unchanged.
    assert migrate.run(apply=True, overwrite=False, report_path=None) == 0
    second = capsys.readouterr().out
    assert '"written": 0' in second
    assert backend.count("users") == 2


def test_dry_run_does_not_write(monkeypatch, capsys) -> None:
    db = _seed_source()
    backend = FakeFirestoreBackend()
    _patch(monkeypatch, db, backend)

    assert migrate.run(apply=False, overwrite=False, report_path=None) == 0
    output = capsys.readouterr().out
    assert '"mode": "dry-run"' in output
    assert backend.count("users") == 0
    assert backend.count("appliances", group=True) == 0


def test_conflicting_document_is_skipped_without_overwrite(monkeypatch) -> None:
    db = _seed_source()
    backend = FakeFirestoreBackend()
    _patch(monkeypatch, db, backend)

    backend.set(
        "users",
        "64b000000000000000000001",
        {"email": "changed@example.com", "full_name": "Changed"},
    )
    assert migrate.run(apply=True, overwrite=False, report_path=None) == 0
    stored = backend.get("users", "64b000000000000000000001")
    assert stored["email"] == "changed@example.com"

    assert migrate.run(apply=True, overwrite=True, report_path=None) == 0
    stored = backend.get("users", "64b000000000000000000001")
    assert stored["email"] == "owner@example.com"
