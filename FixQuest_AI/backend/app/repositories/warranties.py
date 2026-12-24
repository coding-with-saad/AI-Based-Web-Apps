"""Owner-scoped warranty repository (soft delete)."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import WARRANTIES


class WarrantyRepository:
    """All methods require an owner_id and scope queries by it."""

    def __init__(self, db: Database) -> None:
        self.collection = db[WARRANTIES]

    def create(self, owner_id: ObjectId, data: dict[str, Any]) -> dict[str, Any]:
        now = utcnow()
        document = {**data, "owner_id": owner_id, "created_at": now, "updated_at": now}
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def get_by_id(
        self, owner_id: ObjectId, warranty_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.collection.find_one(
            {
                "_id": warranty_id,
                "owner_id": owner_id,
                "deleted_at": {"$exists": False},
            }
        )

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        appliance_id: ObjectId | None,
        expiring_before: datetime | None,
        skip: int,
        limit: int,
        status: str | None = None,
        today: date | None = None,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {
            "owner_id": owner_id,
            "deleted_at": {"$exists": False},
        }
        if appliance_id is not None:
            query["appliance_id"] = appliance_id
        if expiring_before is not None:
            query["expires_on"] = {"$lte": expiring_before}
        if status:
            today_value = today or datetime.now(timezone.utc).date()
            today_dt = datetime.combine(today_value, time.min, tzinfo=timezone.utc)
            window_dt = today_dt + timedelta(days=30)
            if status == "not_started":
                query["starts_on"] = {"$gt": today_dt}
            elif status == "expired":
                query["expires_on"] = {"$lt": today_dt}
            elif status == "expiring_soon":
                query["starts_on"] = {"$lte": today_dt}
                query["expires_on"] = {
                    "$gte": today_dt,
                    "$lte": window_dt,
                }
            elif status == "active":
                query["starts_on"] = {"$lte": today_dt}
                query["expires_on"] = {"$gt": window_dt}
        if search and search.strip():
            from app.repositories.search_utils import escape_regex

            pattern = escape_regex(search)
            search_clause = {
                "$or": [
                    {"provider_name": {"$regex": pattern, "$options": "i"}},
                    {"policy_number": {"$regex": pattern, "$options": "i"}},
                    {"coverage_summary": {"$regex": pattern, "$options": "i"}},
                    {
                        "appliance_snapshot.name": {
                            "$regex": pattern,
                            "$options": "i",
                        }
                    },
                ]
            }
            query = {"$and": [query, search_clause]}

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("expires_on", 1), ("created_at", 1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def update_by_owner(
        self, owner_id: ObjectId, warranty_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        payload = dict(updates)
        payload["updated_at"] = utcnow()
        return self.collection.find_one_and_update(
            {
                "_id": warranty_id,
                "owner_id": owner_id,
                "deleted_at": {"$exists": False},
            },
            {"$set": payload},
            return_document=ReturnDocument.AFTER,
        )

    def delete_by_owner(self, owner_id: ObjectId, warranty_id: ObjectId) -> bool:
        """Soft-delete: retain the record but hide it from owner-facing queries."""
        now = utcnow()
        result = self.collection.update_one(
            {
                "_id": warranty_id,
                "owner_id": owner_id,
                "deleted_at": {"$exists": False},
            },
            {"$set": {"deleted_at": now, "updated_at": now}},
        )
        return result.modified_count == 1
