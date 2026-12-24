"""Idempotent index initialization.

`create_indexes` is idempotent in MongoDB: an identical existing index is a
no-op. No index or collection is ever dropped here.
"""

from __future__ import annotations

import logging

from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.database import Database
from pymongo.errors import PyMongoError

from app.db.client import assert_safe_database_for_environment
from app.db.collections import (
    APPLIANCES,
    AUDIT_LOGS,
    AUTH_IDENTITIES,
    DIAGNOSES,
    FEEDBACK,
    MAINTENANCE_TASKS,
    TECHNICIANS,
    USERS,
    WARRANTIES,
    CONVERSATIONS,
    NOTIFICATIONS,
)

logger = logging.getLogger(__name__)

# Collection -> ordered list of index models. Names are explicit and stable.
INDEX_SPECS: dict[str, list[IndexModel]] = {
    USERS: [
        IndexModel([("email", ASCENDING)], unique=True, name="uniq_users_email"),
        IndexModel([("role", ASCENDING)], name="users_role"),
    ],
    AUTH_IDENTITIES: [
        IndexModel(
            [("user_id", ASCENDING)],
            unique=True,
            name="uniq_auth_identities_user_id",
        ),
        IndexModel([("email", ASCENDING)], name="auth_identities_email"),
    ],
    APPLIANCES: [
        IndexModel(
            [("owner_id", ASCENDING), ("created_at", DESCENDING)],
            name="appliances_owner_created",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("category", ASCENDING)],
            name="appliances_owner_category",
        ),
    ],
    DIAGNOSES: [
        IndexModel(
            [("owner_id", ASCENDING), ("created_at", DESCENDING)],
            name="diagnoses_owner_created",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("appliance_id", ASCENDING)],
            name="diagnoses_owner_appliance",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("urgency", ASCENDING)],
            name="diagnoses_owner_urgency",
        ),
    ],
    MAINTENANCE_TASKS: [
        IndexModel(
            [("owner_id", ASCENDING), ("status", ASCENDING), ("due_date", ASCENDING)],
            name="maintenance_owner_status_due",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("due_date", ASCENDING)],
            name="maintenance_owner_due",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("appliance_id", ASCENDING), ("due_date", ASCENDING)],
            name="maintenance_owner_appliance_due",
        ),
    ],
    WARRANTIES: [
        IndexModel([("owner_id", ASCENDING)], name="warranties_owner"),
        IndexModel(
            [("owner_id", ASCENDING), ("expires_on", ASCENDING)],
            name="warranties_owner_expires",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("appliance_id", ASCENDING), ("expires_on", ASCENDING)],
            name="warranties_owner_appliance_expires",
        ),
    ],
    TECHNICIANS: [
        IndexModel(
            [("is_active", ASCENDING), ("service_categories", ASCENDING)],
            name="technicians_active_category",
        ),
        IndexModel([("service_area", ASCENDING)], name="technicians_service_area"),
        IndexModel(
            [("seed_key", ASCENDING)],
            unique=True,
            sparse=True,
            name="uniq_technicians_seed_key",
        ),
    ],
    FEEDBACK: [
        IndexModel(
            [("owner_id", ASCENDING), ("diagnosis_id", ASCENDING)],
            unique=True,
            name="uniq_feedback_owner_diagnosis",
        ),
        IndexModel([("diagnosis_id", ASCENDING)], name="feedback_diagnosis"),
        IndexModel(
            [("review_status", ASCENDING), ("created_at", DESCENDING)],
            name="feedback_review_created",
        ),
    ],
    AUDIT_LOGS: [
        IndexModel([("created_at", DESCENDING)], name="audit_created"),
        IndexModel(
            [("actor_id", ASCENDING), ("created_at", DESCENDING)],
            name="audit_actor_created",
        ),
    ],
    CONVERSATIONS: [
        IndexModel(
            [("owner_id", ASCENDING), ("created_at", ASCENDING)],
            name="conversations_owner_created",
        ),
    ],
    NOTIFICATIONS: [
        IndexModel(
            [("owner_id", ASCENDING), ("dedup_key", ASCENDING)],
            unique=True,
            name="uniq_notifications_owner_dedup",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("created_at", DESCENDING)],
            name="notifications_owner_created",
        ),
        IndexModel(
            [("owner_id", ASCENDING), ("is_read", ASCENDING)],
            name="notifications_owner_read",
        ),
    ],
}


def ensure_indexes(db: Database) -> dict[str, int]:
    """Create all indexes idempotently and return a per-collection count.

    Failures for individual indexes are logged and skipped; existing data is
    never modified and nothing is dropped. The caller (startup) decides whether
    a partial result is acceptable for the environment.
    """
    assert_safe_database_for_environment(db.name)

    summary: dict[str, int] = {}
    for collection_name, models in INDEX_SPECS.items():
        collection = db[collection_name]
        created = 0
        for model in models:
            try:
                collection.create_indexes([model])
                created += 1
            except PyMongoError as exc:  # pragma: no cover - defensive logging
                logger.error(
                    "Index creation failed for %s.%s: %s",
                    collection_name,
                    model.document.get("name"),
                    exc,
                )
        summary[collection_name] = created
    return summary
