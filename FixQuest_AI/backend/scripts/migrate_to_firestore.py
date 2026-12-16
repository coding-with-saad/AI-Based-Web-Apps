"""Migrate legacy MongoDB records into the native Firestore layout.

This is a Phase 2 tool: it is non-destructive, idempotent, and reports counts
and validation results. It never deletes anything from MongoDB or Firestore.

Layout written
--------------
- ``users/{users._id}``
- ``auth_identities/{auth_identities._id}`` (Firebase UID key)
- ``users/{owner_id}/appliances/{_id}``
- ``users/{owner_id}/diagnoses/{_id}``
- ``users/{owner_id}/maintenance_tasks/{_id}``
- ``users/{owner_id}/warranties/{_id}``
- ``users/{owner_id}/conversations/{_id}`` (+ ``messages`` subcollection)
- ``technicians/{_id}``, ``feedback/{_id}``, ``audit_logs/{_id}``
- ``unique_keys/*`` for email, feedback-per-diagnosis, technician seed keys

Usage
-----
    python scripts/migrate_to_firestore.py            # dry run, writes nothing
    python scripts/migrate_to_firestore.py --apply    # perform the migration
    python scripts/migrate_to_firestore.py --apply --overwrite
    python scripts/migrate_to_firestore.py --apply --report migration-report.json

Idempotency: document ids are the existing MongoDB ``_id`` values, so a second
run finds every target document and reports it as unchanged. Conflicting
documents (already in Firestore with different content) are skipped unless
``--overwrite`` is supplied. No destination document is ever deleted.
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, time, timezone
from pathlib import Path
from typing import Any, Iterable

from bson import ObjectId

# Allow `python scripts/migrate_to_firestore.py` from the backend directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.firebase import get_firebase_auth_service  # noqa: E402
from app.core.firestore import get_firestore_service  # noqa: E402
from app.db.client import get_database  # noqa: E402
from app.db.collections import (  # noqa: E402
    APPLIANCES,
    AUDIT_LOGS,
    AUTH_IDENTITIES,
    CONVERSATIONS,
    DIAGNOSES,
    FEEDBACK,
    MAINTENANCE_TASKS,
    TECHNICIANS,
    USERS,
    WARRANTIES,
)
from app.repositories.firestore_repositories import (  # noqa: E402
    _backup_key,
    to_storage,
)

OWNER_SCOPED = {
    APPLIANCES: "appliances",
    DIAGNOSES: "diagnoses",
    MAINTENANCE_TASKS: "maintenance_tasks",
    WARRANTIES: "warranties",
    CONVERSATIONS: "conversations",
}
TOP_LEVEL = (USERS, AUTH_IDENTITIES, TECHNICIANS, FEEDBACK, AUDIT_LOGS)


@dataclass
class CollectionReport:
    collection: str
    source: int = 0
    written: int = 0
    unchanged: int = 0
    conflicts: int = 0
    skipped: int = 0
    errors: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {
            "collection": self.collection,
            "source": self.source,
            "written": self.written,
            "unchanged": self.unchanged,
            "conflicts": self.conflicts,
            "skipped": self.skipped,
            "errors": self.errors,
        }


def _normalize(value: Any) -> Any:
    """Normalise BSON/Python values so comparisons are stable."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc).isoformat()
        return value.astimezone(timezone.utc).isoformat()
    if isinstance(value, date):
        return datetime.combine(value, time.min, tzinfo=timezone.utc).isoformat()
    if isinstance(value, dict):
        return {key: _normalize(item) for key, item in value.items() if key != "_id"}
    if isinstance(value, (list, tuple)):
        return [_normalize(item) for item in value]
    return value


def _document_id(document: dict[str, Any]) -> str:
    return str(document["_id"])


def _owner_id(document: dict[str, Any]) -> str:
    owner = document.get("owner_id")
    if owner is None:
        raise ValueError("owner_id is missing")
    return str(owner)


def _already_equal(
    backend: Any, collection: str, doc_id: str, payload: dict[str, Any]
) -> bool | None:
    """Return True/False when the destination exists, None when it is absent."""
    existing = backend.get(collection, doc_id)
    if existing is None:
        return None
    existing.pop("_id", None)
    return _normalize(existing) == _normalize(payload)


def _write(
    backend: Any,
    collection: str,
    doc_id: str,
    payload: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    equal = _already_equal(backend, collection, doc_id, payload)
    if equal is True:
        report.unchanged += 1
        return
    if equal is False and not overwrite:
        report.conflicts += 1
        return
    if not apply:
        report.written += 1
        return
    backend.set(collection, doc_id, payload, merge=False)
    if equal is False:
        report.conflicts += 1  # overwritten conflict, still surfaced
    else:
        report.written += 1


def _ensure_unique_key(
    backend: Any,
    key: str,
    value: str,
    *,
    apply: bool,
    report: CollectionReport,
) -> None:
    existing = backend.get("unique_keys", key)
    if existing is None:
        if apply:
            backend.set("unique_keys", key, {"value": value})
        report.written += 1
    elif str(existing.get("value")) != str(value):
        report.conflicts += 1


def _plain_payload(document: dict[str, Any]) -> dict[str, Any]:
    payload = dict(document)
    payload.pop("_id", None)
    return to_storage(payload)


def _migrate_user(
    backend: Any,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    doc_id = _document_id(document)
    payload = _plain_payload(document)
    _write(
        backend,
        USERS,
        doc_id,
        payload,
        apply=apply,
        overwrite=overwrite,
        report=report,
    )
    email = document.get("email")
    if email:
        _ensure_unique_key(
            backend,
            _backup_key("users_email", str(email)),
            doc_id,
            apply=apply,
            report=report,
        )


def _migrate_identity(
    backend: Any,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    doc_id = _document_id(document)
    payload = _plain_payload(document)
    _write(
        backend,
        AUTH_IDENTITIES,
        doc_id,
        payload,
        apply=apply,
        overwrite=overwrite,
        report=report,
    )


def _migrate_technician(
    backend: Any,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    doc_id = _document_id(document)
    payload = _plain_payload(document)
    _write(
        backend,
        TECHNICIANS,
        doc_id,
        payload,
        apply=apply,
        overwrite=overwrite,
        report=report,
    )
    seed_key = document.get("seed_key")
    if seed_key:
        _ensure_unique_key(
            backend,
            _backup_key("technician_seed", str(seed_key)),
            doc_id,
            apply=apply,
            report=report,
        )


def _migrate_feedback(
    backend: Any,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    doc_id = _document_id(document)
    payload = _plain_payload(document)
    payload.setdefault("review_status", "pending")
    _write(
        backend,
        FEEDBACK,
        doc_id,
        payload,
        apply=apply,
        overwrite=overwrite,
        report=report,
    )
    owner = document.get("owner_id")
    diagnosis = document.get("diagnosis_id")
    if owner is not None and diagnosis is not None:
        _ensure_unique_key(
            backend,
            _backup_key("feedback", str(owner), str(diagnosis)),
            doc_id,
            apply=apply,
            report=report,
        )


def _migrate_audit(
    backend: Any,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    doc_id = _document_id(document)
    _write(
        backend,
        AUDIT_LOGS,
        doc_id,
        _plain_payload(document),
        apply=apply,
        overwrite=overwrite,
        report=report,
    )


def _migrate_owned(
    backend: Any,
    collection: str,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    owner = _owner_id(document)
    path = f"users/{owner}/{collection}"
    _write(
        backend,
        path,
        _document_id(document),
        _plain_payload(document),
        apply=apply,
        overwrite=overwrite,
        report=report,
    )


def _migrate_conversation(
    backend: Any,
    document: dict[str, Any],
    *,
    apply: bool,
    overwrite: bool,
    report: CollectionReport,
) -> None:
    owner = _owner_id(document)
    path = f"users/{owner}/conversations"
    doc_id = _document_id(document)
    messages = list(document.get("messages") or [])
    payload = _plain_payload(document)
    payload.pop("messages", None)
    payload["message_count"] = int(
        document.get("message_count", len(messages))
    )
    _write(
        backend,
        path,
        doc_id,
        payload,
        apply=apply,
        overwrite=overwrite,
        report=report,
    )
    for index, message in enumerate(messages):
        message_id = str(message.get("_id") or f"{doc_id}-message-{index:04d}")
        message_payload = to_storage(
            {key: value for key, value in message.items() if key != "_id"}
        )
        message_payload.setdefault("created_at", document.get("created_at"))
        _write(
            backend,
            f"{path}/{doc_id}/messages",
            message_id,
            message_payload,
            apply=apply,
            overwrite=overwrite,
            report=report,
        )


def _iter_source(db: Any, collection: str) -> Iterable[dict[str, Any]]:
    return db[collection].find({})


def _validate_counts(
    db: Any, backend: Any, reports: dict[str, CollectionReport]
) -> dict[str, Any]:
    """Compare source counts with destination counts by deterministic ids."""
    destination_counts = {
        USERS: backend.count(USERS),
        AUTH_IDENTITIES: backend.count(AUTH_IDENTITIES),
        TECHNICIANS: backend.count(TECHNICIANS),
        FEEDBACK: backend.count(FEEDBACK),
        AUDIT_LOGS: backend.count(AUDIT_LOGS),
    }
    for collection in OWNER_SCOPED:
        destination_counts[collection] = backend.count(collection, group=True)

    source_counts: dict[str, int] = {}
    for collection in reports:
        if collection in destination_counts:
            source_counts[collection] = reports[collection].source
        else:
            source_counts[collection] = reports[collection].source

    missing: dict[str, int] = {}
    for collection, source in source_counts.items():
        destination = destination_counts.get(collection)
        if destination is None:
            continue
        if destination < source:
            missing[collection] = source - destination

    return {
        "source_counts": source_counts,
        "firestore_counts": destination_counts,
        "missing_documents": missing,
        "ok": not missing,
    }


def run(
    *,
    apply: bool,
    overwrite: bool,
    report_path: Path | None,
) -> int:
    settings = get_settings()
    if not settings.mongodb_uri:
        print("MONGODB_URI is not configured; nothing to migrate.", file=sys.stderr)
        return 2
    if not settings.firebase_configured:
        print(
            "Firebase/Firestore is not configured; set FIREBASE_* credentials.",
            file=sys.stderr,
        )
        return 2

    db = get_database()
    # Force Firebase Admin initialization before creating the Firestore client.
    get_firebase_auth_service().app
    backend = get_firestore_service().backend

    reports: dict[str, CollectionReport] = {}
    for collection in (*TOP_LEVEL, *OWNER_SCOPED):
        reports[collection] = CollectionReport(collection=collection)

    handlers = {
        USERS: _migrate_user,
        AUTH_IDENTITIES: _migrate_identity,
        TECHNICIANS: _migrate_technician,
        FEEDBACK: _migrate_feedback,
        AUDIT_LOGS: _migrate_audit,
    }

    for collection in TOP_LEVEL:
        report = reports[collection]
        for document in _iter_source(db, collection):
            report.source += 1
            try:
                handlers[collection](
                    backend,
                    document,
                    apply=apply,
                    overwrite=overwrite,
                    report=report,
                )
            except Exception as exc:  # noqa: BLE001 - keep migrating, report it
                report.skipped += 1
                report.errors.append(f"{document.get('_id')}: {exc}")

    for collection in OWNER_SCOPED:
        report = reports[collection]
        for document in _iter_source(db, collection):
            report.source += 1
            try:
                if collection == CONVERSATIONS:
                    _migrate_conversation(
                        backend,
                        document,
                        apply=apply,
                        overwrite=overwrite,
                        report=report,
                    )
                else:
                    _migrate_owned(
                        backend,
                        collection,
                        document,
                        apply=apply,
                        overwrite=overwrite,
                        report=report,
                    )
            except Exception as exc:  # noqa: BLE001
                report.skipped += 1
                report.errors.append(f"{document.get('_id')}: {exc}")

    validation = _validate_counts(db, backend, reports)
    summary = {
        "mode": "apply" if apply else "dry-run",
        "overwrite": overwrite,
        "collections": [report.as_dict() for report in reports.values()],
        "validation": validation,
    }

    print(json.dumps(summary, indent=2))
    if report_path is not None:
        report_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(f"Report written to {report_path}")

    if any(report.errors for report in reports.values()):
        return 1
    if apply and not validation["ok"]:
        return 1
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Write to Firestore. Without it the tool performs a dry run.",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Replace Firestore documents that already exist with different data.",
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=None,
        help="Optional path to write the JSON counts/validation report.",
    )
    args = parser.parse_args()
    return run(apply=args.apply, overwrite=args.overwrite, report_path=args.report)


if __name__ == "__main__":
    raise SystemExit(main())
