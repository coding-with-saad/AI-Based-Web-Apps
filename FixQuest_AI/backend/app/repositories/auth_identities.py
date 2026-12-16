"""Firebase UID ↔ MongoDB user identity mapping.

This collection is the temporary Phase 1/2 bridge. Application records continue
to reference the stable legacy `users._id`, while Firebase owns credentials.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from bson import ObjectId
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import AUTH_IDENTITIES


class AuthIdentityRepository:
    def __init__(self, db: Database) -> None:
        self.collection = db[AUTH_IDENTITIES]

    def get_by_uid(self, firebase_uid: str) -> dict[str, Any] | None:
        return self.collection.find_one({"_id": firebase_uid})

    def get_by_user_id(self, user_id: ObjectId) -> dict[str, Any] | None:
        return self.collection.find_one({"user_id": user_id})

    def create(
        self,
        *,
        firebase_uid: str,
        user_id: ObjectId,
        email: str,
        now: datetime | None = None,
    ) -> dict[str, Any]:
        timestamp = now or utcnow()
        document = {
            "_id": firebase_uid,
            "user_id": user_id,
            "email": email,
            "provider": "password",
            "linked_at": timestamp,
            "last_login_at": timestamp,
        }
        self.collection.insert_one(document)
        return document

    def touch(self, firebase_uid: str, now: datetime | None = None) -> None:
        self.collection.update_one(
            {"_id": firebase_uid},
            {"$set": {"last_login_at": now or utcnow()}},
        )

    def delete(self, firebase_uid: str) -> None:
        self.collection.delete_one({"_id": firebase_uid})
