"""MongoDB conversation repository (legacy backend path).

Mirrors the Firestore conversation repository's public surface. The retention
cap is enforced with a per-owner in-process lock plus an ordered delete; when a
replica set is available a caller may wrap the same operations in a transaction,
but the cap is already safe against concurrent requests within one process.
"""

from __future__ import annotations

import threading
from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import CONVERSATIONS

_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _owner_lock(owner_id: ObjectId) -> threading.Lock:
    key = str(owner_id)
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


class ConversationRepository:
    def __init__(self, db: Database, *, limit: int = 10) -> None:
        self.collection = db[CONVERSATIONS]
        self.limit = max(1, int(limit))

    def create_with_retention(
        self, owner_id: ObjectId, data: dict[str, Any]
    ) -> tuple[dict[str, Any], str | None]:
        now = utcnow()
        document = {
            **data,
            "owner_id": owner_id,
            "messages": [],
            "message_count": 0,
            "created_at": now,
            "updated_at": now,
        }
        deleted_id: str | None = None
        with _owner_lock(owner_id):
            while self.collection.count_documents({"owner_id": owner_id}) >= self.limit:
                oldest = self.collection.find_one(
                    {"owner_id": owner_id}, sort=[("created_at", 1), ("_id", 1)]
                )
                if oldest is None:
                    break
                self.collection.delete_one({"_id": oldest["_id"]})
                deleted_id = str(oldest["_id"])
            result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document, deleted_id

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {"owner_id": owner_id}
        if search and search.strip():
            from app.repositories.search_utils import escape_regex

            query["title"] = {
                "$regex": escape_regex(search),
                "$options": "i",
            }
        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("created_at", -1), ("_id", -1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def get_by_id(
        self, owner_id: ObjectId, conversation_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.collection.find_one(
            {"_id": conversation_id, "owner_id": owner_id}
        )

    def delete_by_owner(self, owner_id: ObjectId, conversation_id: ObjectId) -> bool:
        result = self.collection.delete_one(
            {"_id": conversation_id, "owner_id": owner_id}
        )
        return result.deleted_count == 1

    def add_message(
        self,
        owner_id: ObjectId,
        conversation_id: ObjectId,
        message: dict[str, Any],
    ) -> dict[str, Any] | None:
        message_doc = {**message, "_id": ObjectId(), "created_at": utcnow()}
        result = self.collection.find_one_and_update(
            {"_id": conversation_id, "owner_id": owner_id},
            {
                "$push": {"messages": message_doc},
                "$inc": {"message_count": 1},
                "$set": {"updated_at": utcnow()},
            },
            return_document=True,
        )
        if result is None:
            return None
        return message_doc

    def add_exchange_messages(
        self,
        owner_id: ObjectId,
        conversation_id: ObjectId,
        user_message: dict[str, Any],
        assistant_message: dict[str, Any],
    ) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """Append a user/assistant pair atomically in one update."""
        now = utcnow()
        user_doc = {**user_message, "_id": ObjectId(), "created_at": now}
        assistant_doc = {
            **assistant_message,
            "_id": ObjectId(),
            "created_at": utcnow(),
        }
        result = self.collection.find_one_and_update(
            {"_id": conversation_id, "owner_id": owner_id},
            {
                "$push": {"messages": {"$each": [user_doc, assistant_doc]}},
                "$inc": {"message_count": 2},
                "$set": {"updated_at": assistant_doc["created_at"]},
            },
            return_document=True,
        )
        if result is None:
            return None
        return user_doc, assistant_doc

    def list_messages(
        self, owner_id: ObjectId, conversation_id: ObjectId
    ) -> list[dict[str, Any]]:
        document = self.get_by_id(owner_id, conversation_id)
        if document is None:
            return []
        return list(document.get("messages", []))


def _unused(value: datetime) -> datetime:  # pragma: no cover - typing helper
    return value
