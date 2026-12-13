"""Audit-log repository: actor/time records for sensitive admin actions."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import AUDIT_LOGS


class AuditRepository:
    def __init__(self, db: Database) -> None:
        self.collection = db[AUDIT_LOGS]

    def record(
        self,
        *,
        actor: dict[str, Any] | None,
        action: str,
        target_collection: str | None = None,
        target_id: ObjectId | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Append an audit entry. Callers must pass non-sensitive metadata only."""
        document = {
            "actor_id": actor["_id"] if actor else None,
            "actor_role": actor.get("role") if actor else None,
            "action": action,
            "target_collection": target_collection,
            "target_id": target_id,
            "metadata": metadata or {},
            "created_at": utcnow(),
        }
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def list_logs(
        self,
        *,
        action: str | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {}
        if action:
            query["action"] = action
        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort("created_at", -1)
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def count(self) -> int:
        return self.collection.count_documents({})


def to_utc_boundary(value: datetime | None) -> datetime | None:
    """Helper retained for future date-filtered audit queries."""
    return value
