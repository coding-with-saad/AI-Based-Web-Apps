"""Owner-scoped diagnosis repository (immutable history records)."""

from __future__ import annotations

from typing import Any

from bson import ObjectId
from pymongo.database import Database

from app.db.collections import DIAGNOSES


class DiagnosisRepository:
    def __init__(self, db: Database) -> None:
        self.collection = db[DIAGNOSES]

    def create(self, owner_id: ObjectId, data: dict[str, Any]) -> dict[str, Any]:
        document = {**data, "owner_id": owner_id}
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def get_by_id(
        self, owner_id: ObjectId, diagnosis_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.collection.find_one({"_id": diagnosis_id, "owner_id": owner_id})

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        appliance_id: ObjectId | None,
        urgency: str | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {"owner_id": owner_id}
        if appliance_id is not None:
            query["appliance_id"] = appliance_id
        if urgency:
            query["urgency"] = urgency

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort("created_at", -1)
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def count_by_owner(self, owner_id: ObjectId) -> int:
        return self.collection.count_documents({"owner_id": owner_id})
