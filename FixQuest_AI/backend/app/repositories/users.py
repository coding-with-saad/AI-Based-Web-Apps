"""User repository (owner/identity-scoped data access)."""

from __future__ import annotations

from datetime import datetime
import re
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import USERS


class UserRepository:
    """Data access for the `users` collection."""

    def __init__(self, db: Database) -> None:
        self.collection = db[USERS]

    def create_user(
        self,
        *,
        email: str,
        password_hash: str | None,
        full_name: str,
        role: str = "user",
        is_demo: bool = False,
        now: datetime | None = None,
    ) -> dict[str, Any]:
        timestamp = now or utcnow()
        document: dict[str, Any] = {
            "email": email,
            "full_name": full_name,
            "role": role,
            "is_active": True,
            "is_demo": is_demo,
            "created_at": timestamp,
            "updated_at": timestamp,
        }
        # Firebase-backed accounts carry no local password hash. Keeping the
        # field absent (rather than null) preserves legacy semantics.
        if password_hash is not None:
            document["password_hash"] = password_hash
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def get_by_email(self, email: str) -> dict[str, Any] | None:
        return self.collection.find_one({"email": email})

    def get_by_id(self, user_id: ObjectId) -> dict[str, Any] | None:
        return self.collection.find_one({"_id": user_id})

    def list_users(
        self,
        *,
        search: str | None,
        role: str | None,
        is_active: bool | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {}
        if role:
            query["role"] = role
        if is_active is not None:
            query["is_active"] = is_active
        if search:
            # Minimal search by email or display name; case-insensitive substring.
            pattern = re.escape(search.strip())
            query["$or"] = [
                {"email": {"$regex": pattern, "$options": "i"}},
                {"full_name": {"$regex": pattern, "$options": "i"}},
            ]

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("created_at", -1), ("_id", -1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def count(self, query: dict[str, Any] | None = None) -> int:
        return self.collection.count_documents(query or {})

    def update_user(self, user_id: ObjectId, updates: dict[str, Any]) -> dict[str, Any] | None:
        """Update allowed fields for a single user and return the new document."""
        payload = dict(updates)
        payload["updated_at"] = utcnow()
        return self.collection.find_one_and_update(
            {"_id": user_id},
            {"$set": payload},
            return_document=ReturnDocument.AFTER,
        )

    def delete_user(self, user_id: ObjectId) -> None:
        """Delete a user document (used only for registration rollback)."""
        self.collection.delete_one({"_id": user_id})
