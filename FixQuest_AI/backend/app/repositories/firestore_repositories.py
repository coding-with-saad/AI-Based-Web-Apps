"""Native Firestore repositories.

These classes mirror the public surface of the Phase 1 PyMongo repositories so
the service layer and API contracts stay unchanged. They are selected through
``DATA_BACKEND=firestore`` (see ``app.core.deps``).

Data layout
-----------
Private, owner-scoped records live in per-user subcollections:
``users/{user_id}/appliances/{id}``, ``.../diagnoses/{id}``,
``.../maintenance_tasks/{id}``, ``.../warranties/{id}``,
``.../conversations/{id}`` (with a ``messages`` subcollection).

Shared/admin records are top-level: ``users``, ``auth_identities``,
``technicians``, ``feedback``, ``audit_logs``. A ``unique_keys`` collection
provides Firestore-native uniqueness for email, feedback-per-diagnosis, and
technician seed keys, because Firestore has no unique indexes.
"""

from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Iterable

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.core.time import utcnow
from app.db.firestore_backend import Filter, Order
from app.repositories.search_utils import query_tokens, search_tokens

_ID_FIELDS = frozenset(
    {
        "owner_id",
        "user_id",
        "appliance_id",
        "diagnosis_id",
        "conversation_id",
        "reviewed_by",
        "created_by",
        "actor_id",
        "target_id",
        "next_task_id",
    }
)


# ---------------------------------------------------------------------------
# Conversion helpers
# ---------------------------------------------------------------------------
def _stringify(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime.combine(value, time.min, tzinfo=timezone.utc)
    if isinstance(value, dict):
        return {key: _stringify(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_stringify(item) for item in value]
    return value


def to_storage(data: dict[str, Any]) -> dict[str, Any]:
    """Convert Python/BSON values into Firestore-storable values."""
    payload: dict[str, Any] = {}
    for key, value in data.items():
        if key == "_id":
            continue
        if key in _ID_FIELDS and value is not None:
            payload[key] = str(value)
        else:
            payload[key] = _stringify(value)
    return payload


def from_storage(
    document: dict[str, Any], *, string_id: bool = False
) -> dict[str, Any]:
    """Restore `_id` to an ObjectId so existing serializers keep working."""
    result = dict(document)
    raw_id = str(result.get("_id", ""))
    if not string_id and ObjectId.is_valid(raw_id):
        result["_id"] = ObjectId(raw_id)
    else:
        result["_id"] = raw_id
    return result


def _paginate(items: list[dict[str, Any]], skip: int, limit: int) -> list[dict[str, Any]]:
    start = max(skip, 0)
    return items[start : start + max(limit, 1)]


def _matches_search(value: Any, needle: str) -> bool:
    return needle in str(value or "").lower()


def _user_path(owner_id: ObjectId | str, name: str) -> str:
    return f"users/{owner_id}/{name}"


def _new_id() -> str:
    return str(ObjectId())


def _backup_key(prefix: str, *parts: str) -> str:
    import hashlib

    joined = "|".join(parts).strip().lower()
    return f"{prefix}:{hashlib.sha256(joined.encode('utf-8')).hexdigest()}"


class _BaseFirestoreRepository:
    def __init__(self, backend) -> None:
        self.backend = backend


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------
class FirestoreUserRepository(_BaseFirestoreRepository):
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
        if password_hash is not None:
            document["password_hash"] = password_hash
        doc_id = _new_id()
        key = _backup_key("users_email", email)

        def _create(tx) -> None:
            if tx.get("unique_keys", key) is not None:
                raise DuplicateKeyError("email already registered")
            if tx.count("users", filters=[("email", "==", email)]) > 0:
                raise DuplicateKeyError("email already registered")
            tx.set("unique_keys", key, {"value": doc_id})
            tx.set("users", doc_id, document)

        self.backend.run_transaction(_create)
        return from_storage({**document, "_id": doc_id})

    def get_by_email(self, email: str) -> dict[str, Any] | None:
        docs = self.backend.query("users", filters=[("email", "==", email)], limit=1)
        return from_storage(docs[0]) if docs else None

    def get_by_id(self, user_id: ObjectId) -> dict[str, Any] | None:
        document = self.backend.get("users", str(user_id))
        return from_storage(document) if document else None

    def list_users(
        self,
        *,
        search: str | None,
        role: str | None,
        is_active: bool | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        filters: list[Filter] = []
        if role:
            filters.append(("role", "==", role))
        if is_active is not None:
            filters.append(("is_active", "==", is_active))
        order = [Order("created_at", True)]
        if search:
            documents = [
                from_storage(doc)
                for doc in self.backend.query("users", filters=filters, order=order)
            ]
            needle = search.strip().lower()
            documents = [
                doc
                for doc in documents
                if _matches_search(doc.get("email"), needle)
                or _matches_search(doc.get("full_name"), needle)
            ]
            documents.sort(key=lambda doc: (doc["created_at"], doc["_id"]), reverse=True)
            return _paginate(documents, skip, limit), len(documents)

        total = self.backend.count("users", filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                "users",
                filters=filters,
                order=order,
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def count(self, query: dict[str, Any] | None = None) -> int:
        query = query or {}
        filters: list[Filter] = []
        excluded_id = None
        for key, value in query.items():
            if key == "_id" and isinstance(value, dict) and "$ne" in value:
                excluded_id = value["$ne"]
            else:
                filters.append((key, "==", value))
        documents = self.backend.query("users", filters=filters)
        if excluded_id is not None:
            documents = [
                doc for doc in documents if str(doc["_id"]) != str(excluded_id)
            ]
        return len(documents)

    def update_user(
        self, user_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        current = self.backend.get("users", str(user_id))
        if current is None:
            return None
        payload = to_storage({**updates, "updated_at": utcnow()})
        self.backend.update("users", str(user_id), payload)
        updated = self.backend.get("users", str(user_id))
        return from_storage(updated) if updated else None

    def delete_user(self, user_id: ObjectId) -> None:
        document = self.backend.get("users", str(user_id))
        self.backend.delete("users", str(user_id))
        if document and document.get("email"):
            key = _backup_key("users_email", str(document["email"]))
            try:
                self.backend.delete("unique_keys", key)
            except Exception:  # noqa: BLE001 - cleanup is best effort
                pass


class FirestoreAuthIdentityRepository(_BaseFirestoreRepository):
    def get_by_uid(self, firebase_uid: str) -> dict[str, Any] | None:
        document = self.backend.get("auth_identities", firebase_uid)
        return from_storage(document, string_id=True) if document else None

    def get_by_user_id(self, user_id: ObjectId) -> dict[str, Any] | None:
        docs = self.backend.query(
            "auth_identities", filters=[("user_id", "==", str(user_id))], limit=1
        )
        return from_storage(docs[0], string_id=True) if docs else None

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
            "user_id": str(user_id),
            "email": email,
            "provider": "password",
            "linked_at": timestamp,
            "last_login_at": timestamp,
        }

        def _create(tx) -> None:
            if tx.get("auth_identities", firebase_uid) is not None:
                raise DuplicateKeyError("identity already linked")
            tx.set("auth_identities", firebase_uid, document)

        self.backend.run_transaction(_create)
        return from_storage({**document, "_id": firebase_uid}, string_id=True)

    def touch(self, firebase_uid: str, now: datetime | None = None) -> None:
        if self.backend.get("auth_identities", firebase_uid) is None:
            return
        self.backend.update(
            "auth_identities", firebase_uid, {"last_login_at": now or utcnow()}
        )

    def delete(self, firebase_uid: str) -> None:
        self.backend.delete("auth_identities", firebase_uid)


# ---------------------------------------------------------------------------
# Owner-scoped subcollections
# ---------------------------------------------------------------------------
class FirestoreApplianceRepository(_BaseFirestoreRepository):
    def create(self, owner_id: ObjectId, data: dict[str, Any]) -> dict[str, Any]:
        now = utcnow()
        document = {
            **to_storage(data),
            "owner_id": str(owner_id),
            "status": "active",
            "created_at": now,
            "updated_at": now,
            "search_tokens": search_tokens(
                data.get("name"), data.get("brand"), data.get("model")
            ),
        }
        doc_id = _new_id()
        self.backend.set(_user_path(owner_id, "appliances"), doc_id, document)
        return from_storage({**document, "_id": doc_id})

    def get_by_id(
        self, owner_id: ObjectId, appliance_id: ObjectId
    ) -> dict[str, Any] | None:
        document = self.backend.get(
            _user_path(owner_id, "appliances"), str(appliance_id)
        )
        return from_storage(document) if document else None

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
        filters: list[Filter] = []
        if category:
            filters.append(("category", "==", category))
        if status:
            filters.append(("status", "==", status))
        path = _user_path(owner_id, "appliances")
        order = [Order("created_at", True)]
        filters.extend(
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        )

        total = self.backend.count(path, filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                path,
                filters=filters,
                order=order,
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def update_by_owner(
        self, owner_id: ObjectId, appliance_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        path = _user_path(owner_id, "appliances")
        current = self.backend.get(path, str(appliance_id))
        if current is None:
            return None
        payload = to_storage({**updates, "updated_at": utcnow()})
        if {"name", "brand", "model"} & set(updates):
            merged = {**current, **updates}
            payload["search_tokens"] = search_tokens(
                merged.get("name"), merged.get("brand"), merged.get("model")
            )
        self.backend.update(path, str(appliance_id), payload)
        document = self.backend.get(path, str(appliance_id))
        return from_storage(document) if document else None

    def soft_delete(
        self, owner_id: ObjectId, appliance_id: ObjectId
    ) -> dict[str, Any] | None:
        return self.update_by_owner(
            owner_id, appliance_id, {"status": "retired"}
        )


class FirestoreDiagnosisRepository(_BaseFirestoreRepository):
    def create(self, owner_id: ObjectId, data: dict[str, Any]) -> dict[str, Any]:
        snapshot = data.get("appliance_snapshot") or {}
        document = {
            **to_storage(data),
            "owner_id": str(owner_id),
            "search_tokens": search_tokens(
                data.get("symptoms"),
                data.get("input_summary"),
                snapshot.get("name") if isinstance(snapshot, dict) else None,
            ),
        }
        doc_id = _new_id()
        self.backend.set(_user_path(owner_id, "diagnoses"), doc_id, document)
        return from_storage({**document, "_id": doc_id})

    def get_by_id(
        self, owner_id: ObjectId, diagnosis_id: ObjectId
    ) -> dict[str, Any] | None:
        document = self.backend.get(
            _user_path(owner_id, "diagnoses"), str(diagnosis_id)
        )
        return from_storage(document) if document else None

    def delete_by_owner(self, owner_id: ObjectId, diagnosis_id: ObjectId) -> bool:
        path = _user_path(owner_id, "diagnoses")
        if self.backend.get(path, str(diagnosis_id)) is None:
            return False
        self.backend.delete(path, str(diagnosis_id))
        return True

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        appliance_id: ObjectId | None,
        urgency: str | None,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        filters: list[Filter] = []
        if appliance_id is not None:
            filters.append(("appliance_id", "==", str(appliance_id)))
        if urgency:
            filters.append(("urgency", "==", urgency))
        filters.extend(
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        )
        path = _user_path(owner_id, "diagnoses")
        total = self.backend.count(path, filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                path,
                filters=filters,
                order=[Order("created_at", True)],
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def count_by_owner(self, owner_id: ObjectId) -> int:
        return self.backend.count(_user_path(owner_id, "diagnoses"))


class FirestoreMaintenanceRepository(_BaseFirestoreRepository):
    def create(
        self,
        owner_id: ObjectId,
        data: dict[str, Any],
        *,
        document_id: ObjectId | None = None,
    ) -> dict[str, Any]:
        now = utcnow()
        document = {
            **to_storage(data),
            "owner_id": str(owner_id),
            "deleted_at": None,
            "created_at": now,
            "updated_at": now,
            "search_tokens": search_tokens(
                data.get("title"), data.get("description")
            ),
        }
        doc_id = str(document_id) if document_id is not None else _new_id()
        path = _user_path(owner_id, "maintenance_tasks")

        def _create(tx) -> dict[str, Any]:
            existing = tx.get(path, doc_id)
            if existing is not None:
                return from_storage(existing)
            tx.set(path, doc_id, document)
            return from_storage({**document, "_id": doc_id})

        return self.backend.run_transaction(_create)

    def get_by_id(
        self, owner_id: ObjectId, task_id: ObjectId
    ) -> dict[str, Any] | None:
        document = self.backend.get(
            _user_path(owner_id, "maintenance_tasks"), str(task_id)
        )
        if not document or document.get("deleted_at"):
            return None
        return from_storage(document)

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        status: str | None,
        appliance_id: ObjectId | None,
        due_before: datetime | None,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        filters: list[Filter] = []
        if status:
            filters.append(("status", "==", status))
        if appliance_id is not None:
            filters.append(("appliance_id", "==", str(appliance_id)))
        if due_before is not None:
            filters.append(("due_date", "<=", due_before))
        filters.extend(
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        )
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                _user_path(owner_id, "maintenance_tasks"),
                filters=filters,
                order=[Order("due_date"), Order("created_at")],
            )
            if not doc.get("deleted_at")
        ]
        return _paginate(documents, skip, limit), len(documents)

    def update_by_owner(
        self, owner_id: ObjectId, task_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        path = _user_path(owner_id, "maintenance_tasks")
        current = self.backend.get(path, str(task_id))
        if not current or current.get("deleted_at"):
            return None
        payload = to_storage({**updates, "updated_at": utcnow()})
        if "title" in updates or "description" in updates:
            payload["search_tokens"] = search_tokens(
                updates.get("title", current.get("title")),
                updates.get("description", current.get("description")),
            )
        self.backend.update(path, str(task_id), payload)
        document = self.backend.get(path, str(task_id))
        return from_storage(document) if document else None

    def set_next_task_id(
        self, owner_id: ObjectId, task_id: ObjectId, next_task_id: ObjectId
    ) -> None:
        path = _user_path(owner_id, "maintenance_tasks")
        if self.backend.get(path, str(task_id)) is None:
            return
        self.backend.update(path, str(task_id), {"next_task_id": str(next_task_id)})

    def delete_by_owner(self, owner_id: ObjectId, task_id: ObjectId) -> bool:
        path = _user_path(owner_id, "maintenance_tasks")
        current = self.backend.get(path, str(task_id))
        if not current or current.get("deleted_at"):
            return False
        now = utcnow()
        self.backend.update(
            path, str(task_id), {"deleted_at": now, "updated_at": now}
        )
        return True


class FirestoreWarrantyRepository(_BaseFirestoreRepository):
    def create(self, owner_id: ObjectId, data: dict[str, Any]) -> dict[str, Any]:
        now = utcnow()
        snapshot = data.get("appliance_snapshot") or {}
        document = {
            **to_storage(data),
            "owner_id": str(owner_id),
            "deleted_at": None,
            "created_at": now,
            "updated_at": now,
            "search_tokens": search_tokens(
                data.get("provider_name"),
                data.get("policy_number"),
                data.get("coverage_summary"),
                snapshot.get("name") if isinstance(snapshot, dict) else None,
            ),
        }
        doc_id = _new_id()
        self.backend.set(_user_path(owner_id, "warranties"), doc_id, document)
        return from_storage({**document, "_id": doc_id})

    def get_by_id(
        self, owner_id: ObjectId, warranty_id: ObjectId
    ) -> dict[str, Any] | None:
        document = self.backend.get(
            _user_path(owner_id, "warranties"), str(warranty_id)
        )
        if not document or document.get("deleted_at"):
            return None
        return from_storage(document)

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
        filters: list[Filter] = []
        if appliance_id is not None:
            filters.append(("appliance_id", "==", str(appliance_id)))
        if expiring_before is not None:
            filters.append(("expires_on", "<=", expiring_before))
        if status:
            today_value = today or datetime.now(timezone.utc).date()
            today_dt = datetime.combine(today_value, time.min, tzinfo=timezone.utc)
            window_dt = today_dt + timedelta(days=30)
            if status == "not_started":
                filters.append(("starts_on", ">", today_dt))
            elif status == "expired":
                filters.append(("expires_on", "<", today_dt))
            elif status == "expiring_soon":
                filters.append(("starts_on", "<=", today_dt))
                filters.append(("expires_on", ">=", today_dt))
                filters.append(("expires_on", "<=", window_dt))
            elif status == "active":
                filters.append(("starts_on", "<=", today_dt))
                filters.append(("expires_on", ">", window_dt))
        filters.extend(
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        )
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                _user_path(owner_id, "warranties"),
                filters=filters,
                order=[Order("expires_on"), Order("created_at")],
            )
            if not doc.get("deleted_at")
        ]
        return _paginate(documents, skip, limit), len(documents)

    def update_by_owner(
        self, owner_id: ObjectId, warranty_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        path = _user_path(owner_id, "warranties")
        current = self.backend.get(path, str(warranty_id))
        if not current or current.get("deleted_at"):
            return None
        payload = to_storage({**updates, "updated_at": utcnow()})
        searchable = {"provider_name", "policy_number", "coverage_summary", "appliance_snapshot"}
        if searchable & set(updates):
            merged = {**current, **updates}
            snapshot = merged.get("appliance_snapshot") or {}
            payload["search_tokens"] = search_tokens(
                merged.get("provider_name"),
                merged.get("policy_number"),
                merged.get("coverage_summary"),
                snapshot.get("name") if isinstance(snapshot, dict) else None,
            )
        self.backend.update(path, str(warranty_id), payload)
        document = self.backend.get(path, str(warranty_id))
        return from_storage(document) if document else None

    def delete_by_owner(self, owner_id: ObjectId, warranty_id: ObjectId) -> bool:
        path = _user_path(owner_id, "warranties")
        current = self.backend.get(path, str(warranty_id))
        if not current or current.get("deleted_at"):
            return False
        now = utcnow()
        self.backend.update(
            path, str(warranty_id), {"deleted_at": now, "updated_at": now}
        )
        return True


class FirestoreNotificationRepository(_BaseFirestoreRepository):
    """Owner-scoped notifications with transactional dedup-key uniqueness."""

    def _claim_path(self) -> str:
        return "reminder_generation_claims"

    def claim_daily_generation(self, owner_id: ObjectId, day_key: str) -> bool:
        claims = self._claim_path()
        claim_id = f"{owner_id}:{day_key}"
        document = {
            "owner_id": str(owner_id),
            "day": day_key,
            "claimed_at": utcnow(),
        }

        def _claim(tx) -> bool:
            if tx.get(claims, claim_id) is not None:
                return False
            tx.set(claims, claim_id, document)
            return True

        return self.backend.run_transaction(_claim)

    def release_daily_generation(self, owner_id: ObjectId, day_key: str) -> None:
        self.backend.delete(
            self._claim_path(), f"{owner_id}:{day_key}"
        )

    def create_if_absent(
        self, owner_id: ObjectId, data: dict[str, Any]
    ) -> tuple[dict[str, Any], bool]:
        path = _user_path(owner_id, "notifications")
        dedup_key = str(data["dedup_key"])
        key = _backup_key("notifications_dedup", str(owner_id), dedup_key)
        now = utcnow()
        document = {
            **to_storage(data),
            "owner_id": str(owner_id),
            "is_read": False,
            "read_at": None,
            "created_at": now,
            "updated_at": now,
            "search_tokens": search_tokens(
                data.get("title"), data.get("message")
            ),
        }
        doc_id = _new_id()

        def _create(tx):
            existing_key = tx.get("unique_keys", key)
            if existing_key is not None:
                existing_id = str(existing_key.get("value", ""))
                current = tx.get(path, existing_id) if existing_id else None
                if current is not None:
                    return from_storage(current), False
            matches = tx.query(
                path, filters=[("dedup_key", "==", dedup_key)], limit=1
            )
            if matches:
                tx.set(
                    "unique_keys",
                    key,
                    {"value": str(matches[0]["_id"])},
                )
                return from_storage(matches[0]), False
            tx.set("unique_keys", key, {"value": doc_id})
            tx.set(path, doc_id, document)
            return from_storage({**document, "_id": doc_id}), True

        return self.backend.run_transaction(_create)

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        skip: int,
        limit: int,
        search: str | None = None,
        unread: bool | None = None,
        notification_type: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        path = _user_path(owner_id, "notifications")
        filters: list[Filter] = []
        if unread is True:
            filters.append(("is_read", "==", False))
        elif unread is False:
            filters.append(("is_read", "==", True))
        if notification_type:
            filters.append(("type", "==", notification_type))
        filters.extend(
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        )
        total = self.backend.count(path, filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                path,
                filters=filters,
                order=[Order("created_at", True)],
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def count_unread(self, owner_id: ObjectId) -> int:
        return self.backend.count(
            _user_path(owner_id, "notifications"),
            filters=[("is_read", "==", False)],
        )

    def mark_read(
        self, owner_id: ObjectId, notification_id: ObjectId
    ) -> dict[str, Any] | None:
        path = _user_path(owner_id, "notifications")
        target_id = str(notification_id)

        def _mark(tx):
            current = tx.get(path, target_id)
            if current is None:
                return None
            if current.get("is_read"):
                return from_storage(current)
            now = utcnow()
            tx.update(
                path,
                target_id,
                {"is_read": True, "read_at": now, "updated_at": now},
            )
            return from_storage(
                {
                    **current,
                    "is_read": True,
                    "read_at": now,
                    "updated_at": now,
                }
            )

        return self.backend.run_transaction(_mark)

    def mark_all_read(self, owner_id: ObjectId) -> int:
        path = _user_path(owner_id, "notifications")

        def _mark_all(tx) -> int:
            unread = tx.query(path, filters=[("is_read", "==", False)])
            now = utcnow()
            for document in unread:
                tx.update(
                    path,
                    str(document["_id"]),
                    {"is_read": True, "read_at": now, "updated_at": now},
                )
            return len(unread)

        return self.backend.run_transaction(_mark_all)


# ---------------------------------------------------------------------------
# Shared collections
# ---------------------------------------------------------------------------
class FirestoreFeedbackRepository(_BaseFirestoreRepository):
    def create(
        self,
        *,
        owner_id: ObjectId,
        diagnosis_id: ObjectId,
        helpful: bool,
        corrected_category: str | None,
        note: str | None,
    ) -> dict[str, Any]:
        key = _backup_key("feedback", str(owner_id), str(diagnosis_id))
        document = {
            "owner_id": str(owner_id),
            "diagnosis_id": str(diagnosis_id),
            "helpful": helpful,
            "corrected_category": corrected_category,
            "note": note,
            "review_status": "pending",
            "reviewed_by": None,
            "reviewed_at": None,
            "review_note": None,
            "created_at": utcnow(),
            "search_tokens": search_tokens(note, corrected_category, None),
        }
        doc_id = _new_id()

        def _create(tx) -> None:
            if tx.get("unique_keys", key) is not None:
                raise DuplicateKeyError("feedback already submitted")
            tx.set("unique_keys", key, {"value": doc_id})
            tx.set("feedback", doc_id, document)

        self.backend.run_transaction(_create)
        return from_storage({**document, "_id": doc_id})

    def get_by_diagnosis(
        self, owner_id: ObjectId, diagnosis_id: ObjectId
    ) -> dict[str, Any] | None:
        docs = self.backend.query(
            "feedback",
            filters=[
                ("owner_id", "==", str(owner_id)),
                ("diagnosis_id", "==", str(diagnosis_id)),
            ],
            limit=1,
        )
        return from_storage(docs[0]) if docs else None

    def count_by_owner(self, owner_id: ObjectId) -> int:
        return self.backend.count(
            "feedback", filters=[("owner_id", "==", str(owner_id))]
        )

    def get_by_id(self, feedback_id: ObjectId) -> dict[str, Any] | None:
        document = self.backend.get("feedback", str(feedback_id))
        return from_storage(document) if document else None

    def list_for_admin(
        self,
        *,
        review_status: str | None,
        diagnosis_id: ObjectId | None,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        filters: list[Filter] = []
        if diagnosis_id is not None:
            filters.append(("diagnosis_id", "==", str(diagnosis_id)))
        if review_status:
            filters.append(("review_status", "==", review_status))
        filters.extend(
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        )
        total = self.backend.count("feedback", filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                "feedback",
                filters=filters,
                order=[Order("created_at", True)],
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def review(
        self,
        feedback_id: ObjectId,
        *,
        decision: str,
        reviewer_id: ObjectId,
        note: str | None,
    ) -> dict[str, Any] | None:
        if self.backend.get("feedback", str(feedback_id)) is None:
            return None
        current = from_storage(self.backend.get("feedback", str(feedback_id)))
        self.backend.update(
            "feedback",
            str(feedback_id),
            {
                "review_status": decision,
                "reviewed_by": str(reviewer_id),
                "reviewed_at": utcnow(),
                "review_note": note,
                "search_tokens": search_tokens(
                    current.get("note"),
                    current.get("corrected_category"),
                    note,
                ),
            },
        )
        document = self.backend.get("feedback", str(feedback_id))
        return from_storage(document) if document else None

    def count(self) -> int:
        return self.backend.count("feedback")

    def count_by_review_status(self, status: str) -> int:
        return self.backend.count(
            "feedback", filters=[("review_status", "==", status)]
        )


class FirestoreTechnicianRepository(_BaseFirestoreRepository):
    def create(
        self, created_by: ObjectId | None, data: dict[str, Any]
    ) -> dict[str, Any]:
        seed_key = data.get("seed_key")
        key = _backup_key("technician_seed", seed_key) if seed_key else None
        now = utcnow()
        document = {
            **to_storage(data),
            "created_by": str(created_by) if created_by else None,
            "created_at": now,
            "updated_at": now,
        }
        doc_id = _new_id()

        def _create(tx) -> None:
            if key is not None:
                if tx.get("unique_keys", key) is not None:
                    raise DuplicateKeyError("technician seed already exists")
                tx.set("unique_keys", key, {"value": doc_id})
            tx.set("technicians", doc_id, document)

        self.backend.run_transaction(_create)
        return from_storage({**document, "_id": doc_id})

    def get_by_id(
        self, technician_id: ObjectId, *, active_only: bool = False
    ) -> dict[str, Any] | None:
        document = self.backend.get("technicians", str(technician_id))
        if not document:
            return None
        if active_only and not document.get("is_active", False):
            return None
        return from_storage(document)

    def get_by_seed_key(self, seed_key: str) -> dict[str, Any] | None:
        docs = self.backend.query(
            "technicians", filters=[("seed_key", "==", seed_key)], limit=1
        )
        return from_storage(docs[0]) if docs else None

    def list_technicians(
        self,
        *,
        active: bool | None,
        category: str | None,
        service_area: str | None,
        skip: int,
        limit: int,
    ) -> tuple[list[dict[str, Any]], int]:
        filters: list[Filter] = []
        if active is not None:
            filters.append(("is_active", "==", active))
        if category:
            filters.append(("service_categories", "array_contains", category))
        order = [Order("name"), Order("created_at")]
        if service_area:
            documents = [
                from_storage(doc)
                for doc in self.backend.query(
                    "technicians", filters=filters, order=order
                )
            ]
            needle = service_area.strip().lower()
            documents = [
                doc
                for doc in documents
                if needle in str(doc.get("service_area", "")).lower()
            ]
            return _paginate(documents, skip, limit), len(documents)

        total = self.backend.count("technicians", filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                "technicians",
                filters=filters,
                order=order,
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def update(
        self, technician_id: ObjectId, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        if self.backend.get("technicians", str(technician_id)) is None:
            return None
        payload = to_storage({**updates, "updated_at": utcnow()})
        self.backend.update("technicians", str(technician_id), payload)
        document = self.backend.get("technicians", str(technician_id))
        return from_storage(document) if document else None

    def count(self, *, active: bool | None = None, is_demo: bool | None = None) -> int:
        filters: list[Filter] = []
        if active is not None:
            filters.append(("is_active", "==", active))
        if is_demo is not None:
            filters.append(("is_demo", "==", is_demo))
        return self.backend.count("technicians", filters=filters)


class FirestoreAuditRepository(_BaseFirestoreRepository):
    def record(
        self,
        *,
        actor: dict[str, Any] | None,
        action: str,
        target_collection: str | None = None,
        target_id: ObjectId | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        document = {
            "actor_id": str(actor["_id"]) if actor else None,
            "actor_role": actor.get("role") if actor else None,
            "action": action,
            "target_collection": target_collection,
            "target_id": str(target_id) if target_id else None,
            "metadata": _stringify(metadata or {}),
            "created_at": utcnow(),
        }
        doc_id = _new_id()
        self.backend.set("audit_logs", doc_id, document)
        return from_storage({**document, "_id": doc_id})

    def list_logs(
        self, *, action: str | None, skip: int, limit: int
    ) -> tuple[list[dict[str, Any]], int]:
        filters: list[Filter] = []
        if action:
            filters.append(("action", "==", action))
        total = self.backend.count("audit_logs", filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                "audit_logs",
                filters=filters,
                order=[Order("created_at", True)],
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def count(self) -> int:
        return self.backend.count("audit_logs")


class FirestoreStatsRepository(_BaseFirestoreRepository):
    """Cross-user counts for the admin dashboard (collection-group reads)."""

    def snapshot(self) -> dict[str, int]:
        backend = self.backend
        pending_feedback = 0
        for doc in backend.query("feedback"):
            if doc.get("review_status", "pending") == "pending":
                pending_feedback += 1
        return {
            "users_total": backend.count("users"),
            "users_active": backend.count("users", filters=[("is_active", "==", True)]),
            "admins_total": backend.count("users", filters=[("role", "==", "admin")]),
            "admins_active": backend.count(
                "users", filters=[("role", "==", "admin"), ("is_active", "==", True)]
            ),
            "appliances_total": backend.count("appliances", group=True),
            "appliances_active": backend.count(
                "appliances", filters=[("status", "==", "active")], group=True
            ),
            "diagnoses_total": backend.count("diagnoses", group=True),
            "maintenance_tasks_total": backend.count("maintenance_tasks", group=True),
            "warranties_total": backend.count("warranties", group=True),
            "technicians_total": backend.count("technicians"),
            "technicians_active": backend.count(
                "technicians", filters=[("is_active", "==", True)]
            ),
            "technicians_demo": backend.count(
                "technicians", filters=[("is_demo", "==", True)]
            ),
            "feedback_total": backend.count("feedback"),
            "feedback_pending": pending_feedback,
            "feedback_approved": backend.count(
                "feedback", filters=[("review_status", "==", "approved")]
            ),
            "feedback_rejected": backend.count(
                "feedback", filters=[("review_status", "==", "rejected")]
            ),
            "audit_logs_total": backend.count("audit_logs"),
        }


# ---------------------------------------------------------------------------
# Conversations (AI troubleshooting retention)
# ---------------------------------------------------------------------------
class FirestoreConversationRepository(_BaseFirestoreRepository):
    """User-scoped conversations with a transactional 10-record retention cap."""

    def __init__(self, backend, *, limit: int = 10) -> None:
        super().__init__(backend)
        self.limit = max(1, int(limit))

    def create_with_retention(
        self, owner_id: ObjectId, data: dict[str, Any]
    ) -> tuple[dict[str, Any], str | None]:
        """Create a conversation, deleting exactly the oldest one over the cap.

        Returns the new conversation and the id of the deleted conversation (if
        any). The count/delete/create sequence runs in one transaction so two
        concurrent creations cannot exceed the limit.
        """
        path = _user_path(owner_id, "conversations")
        now = utcnow()
        document = {
            **to_storage(data),
            "owner_id": str(owner_id),
            "message_count": 0,
            "created_at": now,
            "updated_at": now,
            "search_tokens": search_tokens(data.get("title")),
        }
        doc_id = _new_id()
        deleted_id: str | None = None

        def _create(tx) -> None:
            nonlocal deleted_id
            existing = tx.query(path, order=[Order("created_at")])
            overflow = max(0, len(existing) - self.limit + 1)
            evicted = existing[:overflow]
            # Firestore needs all reads before writes, and deleting a parent
            # document does not remove its messages subcollection. Read the
            # evicted messages now and delete them in the same transaction.
            evictions: list[tuple[str, str, list[str]]] = []
            for oldest in evicted:
                conversation_id = str(oldest["_id"])
                messages_path = f"{path}/{conversation_id}/messages"
                message_ids = [
                    str(message["_id"]) for message in tx.query(messages_path)
                ]
                evictions.append((conversation_id, messages_path, message_ids))
            for conversation_id, messages_path, message_ids in evictions:
                for message_id in message_ids:
                    tx.delete(messages_path, message_id)
                tx.delete(path, conversation_id)
                deleted_id = conversation_id
            tx.set(path, doc_id, document)

        self.backend.run_transaction(_create)
        return from_storage({**document, "_id": doc_id}), deleted_id

    def list_by_owner(
        self,
        owner_id: ObjectId,
        *,
        skip: int,
        limit: int,
        search: str | None = None,
    ) -> tuple[list[dict[str, Any]], int]:
        path = _user_path(owner_id, "conversations")
        filters: list[Filter] = [
            ("search_tokens", "array_contains", token)
            for token in query_tokens(search)
        ]
        total = self.backend.count(path, filters=filters)
        documents = [
            from_storage(doc)
            for doc in self.backend.query(
                path,
                filters=filters,
                order=[Order("created_at", True)],
                offset=max(skip, 0),
                limit=max(limit, 1),
            )
        ]
        return documents, total

    def get_by_id(
        self, owner_id: ObjectId, conversation_id: ObjectId
    ) -> dict[str, Any] | None:
        document = self.backend.get(
            _user_path(owner_id, "conversations"), str(conversation_id)
        )
        return from_storage(document) if document else None

    def delete_by_owner(self, owner_id: ObjectId, conversation_id: ObjectId) -> bool:
        path = _user_path(owner_id, "conversations")
        if self.backend.get(path, str(conversation_id)) is None:
            return False
        # Delete the parent first so no new message can be appended, then
        # remove the messages subcollection (Firestore does not cascade).
        self.backend.delete(path, str(conversation_id))
        messages_path = f"{path}/{conversation_id}/messages"
        for message in self.backend.query(messages_path):
            self.backend.delete(messages_path, str(message["_id"]))
        return True

    def add_message(
        self,
        owner_id: ObjectId,
        conversation_id: ObjectId,
        message: dict[str, Any],
    ) -> dict[str, Any] | None:
        path = _user_path(owner_id, "conversations")
        message_doc = {**to_storage(message), "created_at": utcnow()}
        message_id = _new_id()
        messages_path = f"{path}/{conversation_id}/messages"

        def _append(tx) -> bool:
            current = tx.get(path, str(conversation_id))
            if current is None:
                return False
            tx.set(messages_path, message_id, message_doc)
            tx.update(
                path,
                str(conversation_id),
                {
                    "message_count": int(current.get("message_count", 0)) + 1,
                    "updated_at": utcnow(),
                },
            )
            return True

        if not self.backend.run_transaction(_append):
            return None
        return from_storage({**message_doc, "_id": message_id})

    def add_exchange_messages(
        self,
        owner_id: ObjectId,
        conversation_id: ObjectId,
        user_message: dict[str, Any],
        assistant_message: dict[str, Any],
    ) -> tuple[dict[str, Any], dict[str, Any]] | None:
        path = _user_path(owner_id, "conversations")
        messages_path = f"{path}/{conversation_id}/messages"
        now = utcnow()
        from datetime import timedelta

        user_doc = {
            **to_storage(user_message),
            "created_at": now,
        }
        assistant_doc = {
            **to_storage(assistant_message),
            "created_at": now + timedelta(milliseconds=1),
        }
        user_id = _new_id()
        assistant_id = _new_id()

        def _append_pair(tx) -> bool:
            current = tx.get(path, str(conversation_id))
            if current is None:
                return False
            tx.set(messages_path, user_id, user_doc)
            tx.set(messages_path, assistant_id, assistant_doc)
            tx.update(
                path,
                str(conversation_id),
                {
                    "message_count": int(current.get("message_count", 0)) + 2,
                    "updated_at": assistant_doc["created_at"],
                },
            )
            return True

        if not self.backend.run_transaction(_append_pair):
            return None
        return (
            from_storage({**user_doc, "_id": user_id}),
            from_storage({**assistant_doc, "_id": assistant_id}),
        )

    def list_messages(
        self, owner_id: ObjectId, conversation_id: ObjectId
    ) -> list[dict[str, Any]]:
        path = f"{_user_path(owner_id, 'conversations')}/{conversation_id}/messages"
        return [
            from_storage(doc)
            for doc in self.backend.query(
                path, order=[Order("created_at"), Order("_id")]
            )
        ]
