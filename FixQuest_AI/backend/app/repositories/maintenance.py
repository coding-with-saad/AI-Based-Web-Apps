"""Owner-scoped maintenance task repository."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.time import utcnow
from app.db.collections import MAINTENANCE_TASKS


class MaintenanceRepository:
    """All methods require an owner_id and scope queries by it."""

    def __init__(self, db: Database) -> None:
        self.collection = db[MAINTENANCE_TASKS]

    def create(
        self,
        owner_id: ObjectId,
        data: dict[str, Any],
        *,
        document_id: ObjectId | None = None,
    ) -> dict[str, Any]:
        now = utcnow()
        document = {**data, "owner_id": owner_id, "created_at": now, "updated_at": now}
        if document_id is not None:
            document["_id"] = document_id
        try:
            result = self.collection.insert_one(document)
        except DuplicateKeyError:
            if document_id is not None:
                existing = self.collection.find_one(
                    {"_id": document_id, "owner_id": owner_id}
                )
                if existing is not None:
                    return existing
            raise
        document["_id"] = result.inserted_id
        return document

    def get_by_id(
        self, owner_id: ObjectId, task_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.collection.find_one(
            {"_id": task_id, "owner_id": owner_id, "deleted_at": {"$exists": False}}
        )

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        status: str | None,
        appliance_id: ObjectId | None,
        due_before: datetime | None,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {
            "owner_id": owner_id,
            "deleted_at": {"$exists": False},
        }
        if status:
            query["status"] = status
        if appliance_id is not None:
            query["appliance_id"] = appliance_id
        if due_before is not None:
            query["due_date"] = {"$lte": due_before}
        if search and search.strip():
            from app.repositories.search_utils import escape_regex

            pattern = escape_regex(search)
            query["$or"] = [
                {"title": {"$regex": pattern, "$options": "i"}},
                {"description": {"$regex": pattern, "$options": "i"}},
            ]

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("due_date", 1), ("created_at", 1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def update_by_owner(
        self, owner_id: ObjectId, task_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        payload = dict(updates)
        payload["updated_at"] = utcnow()
        return self.collection.find_one_and_update(
            {
                "_id": task_id,
                "owner_id": owner_id,
                "deleted_at": {"$exists": False},
            },
            {"$set": payload},
            return_document=ReturnDocument.AFTER,
        )

    def set_next_task_id(
        self, owner_id: ObjectId, task_id: ObjectId, next_task_id: ObjectId
    ) -> None:
        self.collection.update_one(
            {
                "_id": task_id,
                "owner_id": owner_id,
                "deleted_at": {"$exists": False},
            },
            {"$set": {"next_task_id": next_task_id}},
        )

    def delete_by_owner(self, owner_id: ObjectId, task_id: ObjectId) -> bool:
        """Soft-delete: keep the record but hide it from owner-facing queries."""
        now = utcnow()
        result = self.collection.update_one(
            {
                "_id": task_id,
                "owner_id": owner_id,
                "deleted_at": {"$exists": False},
            },
            {"$set": {"deleted_at": now, "updated_at": now}},
        )
        return result.modified_count == 1
