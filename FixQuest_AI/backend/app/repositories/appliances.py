"""Owner-scoped appliance repository."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import APPLIANCES


class ApplianceRepository:
    """All methods require an owner_id and scope queries by it."""

    def __init__(self, db: Database) -> None:
        self.collection = db[APPLIANCES]

    def create(self, owner_id: ObjectId, data: dict[str, Any]) -> dict[str, Any]:
        now = utcnow()
        document = {
            **data,
            "owner_id": owner_id,
            "status": "active",
            "created_at": now,
            "updated_at": now,
        }
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def get_by_id(self, owner_id: ObjectId, appliance_id: ObjectId) -> dict[str, Any] | None:
        return self.collection.find_one({"_id": appliance_id, "owner_id": owner_id})

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        category: str | None,
        status: str,
        search: str | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {"owner_id": owner_id}
        if category:
            query["category"] = category
        if status:
            query["status"] = status
        if search:
            pattern = re.escape(search.strip())
            query["$or"] = [
                {"name": {"$regex": pattern, "$options": "i"}},
                {"brand": {"$regex": pattern, "$options": "i"}},
                {"model": {"$regex": pattern, "$options": "i"}},
            ]

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort("created_at", -1)
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def update_by_owner(
        self, owner_id: ObjectId, appliance_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        payload = dict(updates)
        payload["updated_at"] = utcnow()
        return self.collection.find_one_and_update(
            {"_id": appliance_id, "owner_id": owner_id},
            {"$set": payload},
            return_document=ReturnDocument.AFTER,
        )

    def soft_delete(self, owner_id: ObjectId, appliance_id: ObjectId) -> dict[str, Any] | None:
        return self.collection.find_one_and_update(
            {"_id": appliance_id, "owner_id": owner_id},
            {"$set": {"status": "retired", "updated_at": utcnow()}},
            return_document=ReturnDocument.AFTER,
        )
