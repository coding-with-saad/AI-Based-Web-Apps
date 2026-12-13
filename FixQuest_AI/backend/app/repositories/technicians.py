"""Technician directory repository (not user-owned; admin-managed)."""

from __future__ import annotations

import re
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import TECHNICIANS


class TechnicianRepository:
    def __init__(self, db: Database) -> None:
        self.collection = db[TECHNICIANS]

    def create(
        self, created_by: ObjectId | None, data: dict[str, Any]
    ) -> dict[str, Any]:
        now = utcnow()
        document = {
            **data,
            "created_by": created_by,
            "created_at": now,
            "updated_at": now,
        }
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def get_by_id(
        self, technician_id: ObjectId, *, active_only: bool = False
    ) -> dict[str, Any] | None:
        query: dict[str, Any] = {"_id": technician_id}
        if active_only:
            query["is_active"] = True
        return self.collection.find_one(query)

    def get_by_seed_key(self, seed_key: str) -> dict[str, Any] | None:
        return self.collection.find_one({"seed_key": seed_key})

    def list_technicians(
        self,
        *,
        active: bool | None,
        category: str | None,
        service_area: str | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {}
        if active is not None:
            query["is_active"] = active
        if category:
            query["service_categories"] = category
        if service_area:
            pattern = re.escape(service_area.strip())
            query["service_area"] = {"$regex": pattern, "$options": "i"}

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("name", 1), ("created_at", 1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def update(
        self, technician_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        payload = dict(updates)
        payload["updated_at"] = utcnow()
        return self.collection.find_one_and_update(
            {"_id": technician_id},
            {"$set": payload},
            return_document=ReturnDocument.AFTER,
        )
