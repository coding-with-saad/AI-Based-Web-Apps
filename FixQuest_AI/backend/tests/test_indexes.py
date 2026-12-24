"""Index initialization tests using an in-memory fake database (no real DB)."""

import pytest

from app.db.collections import USERS
from app.db.indexes import INDEX_SPECS, ensure_indexes


class FakeCollection:
    def __init__(self) -> None:
        self.indexes: dict[str, dict] = {}
        self.create_calls = 0

    def create_indexes(self, models) -> None:
        self.create_calls += 1
        for model in models:
            name = model.document["name"]
            # Simulate Mongo's idempotent behavior: same name = no-op.
            self.indexes.setdefault(name, model.document)


class FakeDatabase:
    def __init__(self, name: str = "fixquest_ai_test") -> None:
        self.name = name
        self._collections: dict[str, FakeCollection] = {}

    def __getitem__(self, name: str) -> FakeCollection:
        return self._collections.setdefault(name, FakeCollection())


def test_ensure_indexes_creates_all_specs() -> None:
    db = FakeDatabase()
    summary = ensure_indexes(db)

    total_expected = sum(len(models) for models in INDEX_SPECS.values())
    assert sum(summary.values()) == total_expected

    for collection_name, models in INDEX_SPECS.items():
        assert len(db[collection_name].indexes) == len(models)

    assert "uniq_users_email" in db[USERS].indexes
    assert db[USERS].indexes["uniq_users_email"]["unique"] is True

    notification_indexes = db["notifications"].indexes
    assert set(notification_indexes) == {
        "uniq_notifications_owner_dedup",
        "notifications_owner_created",
        "notifications_owner_read",
    }
    assert notification_indexes["uniq_notifications_owner_dedup"]["unique"] is True
    assert notification_indexes["uniq_notifications_owner_dedup"]["key"] == {
        "owner_id": 1,
        "dedup_key": 1,
    }
    assert notification_indexes["notifications_owner_created"]["key"] == {
        "owner_id": 1,
        "created_at": -1,
    }
    assert notification_indexes["notifications_owner_read"]["key"] == {
        "owner_id": 1,
        "is_read": 1,
    }


def test_ensure_indexes_is_idempotent() -> None:
    db = FakeDatabase()
    ensure_indexes(db)
    first = {name: set(coll.indexes) for name, coll in db._collections.items()}

    ensure_indexes(db)
    second = {name: set(coll.indexes) for name, coll in db._collections.items()}

    assert first == second
    for collection_name, models in INDEX_SPECS.items():
        assert len(db[collection_name].indexes) == len(models)


def test_ensure_indexes_refuses_production_named_db_in_test_env() -> None:
    db = FakeDatabase(name="fixquest_ai")
    with pytest.raises(RuntimeError):
        ensure_indexes(db)
    assert db._collections == {}
