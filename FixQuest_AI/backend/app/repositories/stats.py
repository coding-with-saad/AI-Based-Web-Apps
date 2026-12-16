"""Admin dashboard count aggregation for the MongoDB backend path."""

from __future__ import annotations

from typing import Any

from pymongo.database import Database

from app.db.collections import (
    APPLIANCES,
    AUDIT_LOGS,
    DIAGNOSES,
    FEEDBACK,
    MAINTENANCE_TASKS,
    TECHNICIANS,
    USERS,
    WARRANTIES,
)


class StatsRepository:
    def __init__(self, db: Database) -> None:
        self.db = db

    def snapshot(self) -> dict[str, int]:
        db = self.db
        legacy_pending = {
            "$or": [
                {"review_status": "pending"},
                {"review_status": {"$exists": False}},
            ]
        }
        return {
            "users_total": db[USERS].count_documents({}),
            "users_active": db[USERS].count_documents({"is_active": True}),
            "admins_total": db[USERS].count_documents({"role": "admin"}),
            "admins_active": db[USERS].count_documents(
                {"role": "admin", "is_active": True}
            ),
            "appliances_total": db[APPLIANCES].count_documents({}),
            "appliances_active": db[APPLIANCES].count_documents(
                {"status": "active"}
            ),
            "diagnoses_total": db[DIAGNOSES].count_documents({}),
            "maintenance_tasks_total": db[MAINTENANCE_TASKS].count_documents({}),
            "warranties_total": db[WARRANTIES].count_documents({}),
            "technicians_total": db[TECHNICIANS].count_documents({}),
            "technicians_active": db[TECHNICIANS].count_documents(
                {"is_active": True}
            ),
            "technicians_demo": db[TECHNICIANS].count_documents({"is_demo": True}),
            "feedback_total": db[FEEDBACK].count_documents({}),
            "feedback_pending": db[FEEDBACK].count_documents(
                legacy_pending
            ),
            "feedback_approved": db[FEEDBACK].count_documents(
                {"review_status": "approved"}
            ),
            "feedback_rejected": db[FEEDBACK].count_documents(
                {"review_status": "rejected"}
            ),
            "audit_logs_total": db[AUDIT_LOGS].count_documents({}),
        }
