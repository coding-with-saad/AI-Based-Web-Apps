"""Owner-scoped feedback repository (separate from AI output)."""

from __future__ import annotations

from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.database import Database

from app.core.time import utcnow
from app.db.collections import FEEDBACK


class FeedbackRepository:
    def __init__(self, db: Database) -> None:
        self.collection = db[FEEDBACK]

    def create(
        self,
        *,
        owner_id: ObjectId,
        diagnosis_id: ObjectId,
        helpful: bool,
        corrected_category: str | None,
        note: str | None,
    ) -> dict[str, Any]:
        document = {
            "owner_id": owner_id,
            "diagnosis_id": diagnosis_id,
            "helpful": helpful,
            "corrected_category": corrected_category,
            "note": note,
            "review_status": "pending",
            "reviewed_by": None,
            "reviewed_at": None,
            "review_note": None,
            "created_at": utcnow(),
        }
        result = self.collection.insert_one(document)
        document["_id"] = result.inserted_id
        return document

    def get_by_diagnosis(
        self, owner_id: ObjectId, diagnosis_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.collection.find_one(
            {"owner_id": owner_id, "diagnosis_id": diagnosis_id}
        )

    def count_by_owner(self, owner_id: ObjectId) -> int:
        return self.collection.count_documents({"owner_id": owner_id})

    def get_by_id(self, feedback_id: ObjectId) -> dict[str, Any] | None:
        return self.collection.find_one({"_id": feedback_id})

    def list_for_admin(
        self,
        *,
        review_status: str | None,
        diagnosis_id: ObjectId | None,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        query: dict[str, Any] = {}
        if review_status == "pending":
            # Legacy feedback created before review fields existed is pending.
            query["$or"] = [
                {"review_status": "pending"},
                {"review_status": {"$exists": False}},
            ]
        elif review_status:
            query["review_status"] = review_status
        if diagnosis_id is not None:
            query["diagnosis_id"] = diagnosis_id
        if search and search.strip():
            from app.repositories.search_utils import escape_regex

            pattern = escape_regex(search)
            clauses = [
                query,
                {
                    "$or": [
                        {"note": {"$regex": pattern, "$options": "i"}},
                        {
                            "corrected_category": {
                                "$regex": pattern,
                                "$options": "i",
                            }
                        },
                        {"review_note": {"$regex": pattern, "$options": "i"}},
                    ]
                },
            ]
            query = {"$and": [clause for clause in clauses if clause]}

        total = self.collection.count_documents(query)
        cursor = (
            self.collection.find(query)
            .sort([("created_at", -1), ("_id", -1)])
            .skip(max(skip, 0))
            .limit(max(limit, 1))
        )
        return list(cursor), total

    def review(
        self,
        feedback_id: ObjectId,
        *,
        decision: str,
        reviewer_id: ObjectId,
        note: str | None,
    ) -> dict[str, Any] | None:
        return self.collection.find_one_and_update(
            {"_id": feedback_id},
            {
                "$set": {
                    "review_status": decision,
                    "reviewed_by": reviewer_id,
                    "reviewed_at": utcnow(),
                    "review_note": note,
                }
            },
            return_document=ReturnDocument.AFTER,
        )

    def count(self) -> int:
        return self.collection.count_documents({})

    def count_by_review_status(self, status: str) -> int:
        return self.collection.count_documents({"review_status": status})
