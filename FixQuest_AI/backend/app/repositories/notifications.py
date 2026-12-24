"""Owner-scoped in-app notification repository (MongoDB)."""

from __future__ import annotations

import threading
from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.time import utcnow
from app.db.collections import NOTIFICATIONS, REMINDER_GENERATION_CLAIMS

_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _owner_lock(owner_id: ObjectId) -> threading.Lock:
    key = str(owner_id)
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


class NotificationRepository:
    """All methods require an owner_id and scope queries by it."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self.collection = db[NOTIFICATIONS]
        self.claims = db[REMINDER_GENERATION_CLAIMS]

    def claim_daily_generation(self, owner_id: ObjectId, day_key: str) -> bool:
        """Atomically claim the once-per-day reminder generation slot."""
        claim_id = f"{owner_id}:{day_key}"
        try:
            self.claims.insert_one(
                {
                    "_id": claim_id,
                    "owner_id": owner_id,
                    "day": day_key,
                    "claimed_at": utcnow(),
                }
            )
        except DuplicateKeyError:
            return False
        return True

    def release_daily_generation(self, owner_id: ObjectId, day_key: str) -> None:
        """Release a failed claim so a later retry can recover the same day."""
        self.claims.delete_one(
            {"_id": f"{owner_id}:{day_key}", "owner_id": owner_id}
        )

    def create_if_absent(
        self, owner_id: ObjectId, data: dict[str, Any]
    ) -> tuple[dict[str, Any], bool]:
        """Insert a notification once per (owner, dedup_key).

        A per-owner process lock prevents duplicates within one worker even if
        the unique index has not been created yet; the unique index plus the
        DuplicateKeyError handler make the same guarantee across workers.
        """
        dedup_key = str(data["dedup_key"])
        with _owner_lock(owner_id):
            existing = self.collection.find_one(
                {"owner_id": owner_id, "dedup_key": dedup_key}
            )
            if existing is not None:
                return existing, False

            now = utcnow()
            document = {
                **data,
                "owner_id": owner_id,
                "is_read": False,
                "read_at": None,
                "created_at": now,
                "updated_at": now,
            }
            try:
                result = self.collection.insert_one(document)
            except DuplicateKeyError:
                existing = self.collection.find_one(
                    {"owner_id": owner_id, "dedup_key": dedup_key}
                )
                if existing is not None:
                    return existing, False
                raise
            document["_id"] = result.inserted_id
            return document, True

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        skip: int,
        limit: int,
        search: str | None = None,
        unread: bool | None = None,
        notification_type: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {"owner_id": owner_id}
        if unread is True:
            query["is_read"] = {"$ne": True}
        elif unread is False:
            query["is_read"] = True
        if notification_type:
            query["type"] = notification_type
        if search and search.strip():
            from app.repositories.search_utils import escape_regex

            pattern = escape_regex(search)
            search_clause = {
                "$or": [
                    {"title": {"$regex": pattern, "$options": "i"}},
                    {"message": {"$regex": pattern, "$options": "i"}},
                ]
            }
            if "$or" in query:
                query = {"$and": [query, search_clause]}
            else:
                query.update(search_clause)
        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("created_at", -1), ("_id", -1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def count_unread(self, owner_id: ObjectId) -> int:
        return self.collection.count_documents(
            {"owner_id": owner_id, "is_read": False}
        )

    def get_by_id(
        self, owner_id: ObjectId, notification_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.collection.find_one(
            {"_id": notification_id, "owner_id": owner_id}
        )

    def mark_read(
        self, owner_id: ObjectId, notification_id: ObjectId
    ) -> dict[str, Any] | None:
        existing = self.get_by_id(owner_id, notification_id)
        if existing is None:
            return None
        if existing.get("is_read"):
            return existing
        now = utcnow()
        updated = self.collection.find_one_and_update(
            {
                "_id": notification_id,
                "owner_id": owner_id,
                "is_read": {"$ne": True},
            },
            {"$set": {"is_read": True, "read_at": now, "updated_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        return updated or self.get_by_id(owner_id, notification_id)

    def mark_all_read(self, owner_id: ObjectId) -> int:
        now: datetime = utcnow()
        result = self.collection.update_many(
            {"owner_id": owner_id, "is_read": {"$ne": True}},
            {"$set": {"is_read": True, "read_at": now, "updated_at": now}},
        )
        return int(result.modified_count)
