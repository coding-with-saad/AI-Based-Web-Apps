"""In-app reminder generation and notification service logic.

Generation is triggered only by authenticated notification requests; there is
no background scheduler. Each reminder is deduplicated by source record and
milestone so repeated or concurrent requests remain idempotent.
"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Iterable

from bson import ObjectId

from app.core.errors import ApiError, ErrorCode
from app.core.ids import parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.notifications import NotificationRepository
from app.repositories.warranties import WarrantyRepository
from app.schemas.maintenance import MaintenanceStatus, today_utc
from app.schemas.notifications import (
    NotificationResponse,
    NotificationSourceType,
    NotificationType,
)
from app.schemas.warranties import WarrantyStatus
from app.services.warranty_service import derive_status

MAINTENANCE_DUE_WINDOW_DAYS = 7
WARRANTY_EXPIRY_WINDOW_DAYS = 30
_SCAN_BATCH_SIZE = 100


def _not_found(message: str = "Notification not found.") -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, message, status_code=404)


def _as_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    raise TypeError("Expected a date or datetime.")


def _scan_all(fetch_page) -> list[dict[str, Any]]:
    """Read every owner record in bounded pages (no unbounded query)."""
    items: list[dict[str, Any]] = []
    skip = 0
    while True:
        batch, total = fetch_page(skip=skip, limit=_SCAN_BATCH_SIZE)
        items.extend(batch)
        if not batch or len(items) >= total:
            return items
        skip += len(batch)


def _eligible_appliance(
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    appliance_id: Any,
    cache: dict[str, bool],
) -> bool:
    """Return False when a linked appliance is missing, deleted, or retired."""
    if appliance_id is None:
        return True
    key = str(appliance_id)
    if key in cache:
        return cache[key]
    try:
        parsed_id = parse_object_id(appliance_id)
    except ValueError:
        cache[key] = False
        return False
    appliance = appliance_repo.get_by_id(owner_id, parsed_id)
    eligible = (
        appliance is not None
        and appliance.get("status", "active") == "active"
    )
    cache[key] = eligible
    return eligible


def _reminder_payloads(
    owner_id: ObjectId,
    maintenance_repo: MaintenanceRepository,
    warranty_repo: WarrantyRepository,
    appliance_repo: ApplianceRepository,
    *,
    today: date,
) -> Iterable[dict[str, Any]]:
    appliance_cache: dict[str, bool] = {}

    tasks = _scan_all(
        lambda **page: maintenance_repo.list_by_owner(
            owner_id,
            status=MaintenanceStatus.PENDING.value,
            appliance_id=None,
            due_before=None,
            **page,
        )
    )
    for task in tasks:
        if task.get("status") != MaintenanceStatus.PENDING.value:
            continue
        if task.get("deleted_at"):
            continue
        if not _eligible_appliance(
            appliance_repo, owner_id, task.get("appliance_id"), appliance_cache
        ):
            continue

        due = _as_date(task["due_date"])
        days_until_due = (due - today).days
        source_id = str(task["_id"])
        if days_until_due < 0:
            yield {
                "type": NotificationType.OVERDUE_MAINTENANCE.value,
                "title": "Maintenance overdue",
                "message": (
                    f'"{task["title"]}" was due on {due.isoformat()} '
                    "and is now overdue."
                ),
                "source_type": NotificationSourceType.MAINTENANCE_TASK.value,
                "source_id": source_id,
                "dedup_key": f"maintenance:{source_id}:overdue",
            }
        elif days_until_due <= MAINTENANCE_DUE_WINDOW_DAYS:
            when = (
                "today"
                if days_until_due == 0
                else f"in {days_until_due} day"
                + ("" if days_until_due == 1 else "s")
            )
            yield {
                "type": NotificationType.MAINTENANCE_DUE.value,
                "title": "Maintenance due soon",
                "message": (
                    f'"{task["title"]}" is due {when} '
                    f"({due.isoformat()})."
                ),
                "source_type": NotificationSourceType.MAINTENANCE_TASK.value,
                "source_id": source_id,
                "dedup_key": f"maintenance:{source_id}:due_7d",
            }

    warranties = _scan_all(
        lambda **page: warranty_repo.list_by_owner(
            owner_id,
            appliance_id=None,
            expiring_before=None,
            **page,
        )
    )
    for warranty in warranties:
        if warranty.get("deleted_at"):
            continue
        if not _eligible_appliance(
            appliance_repo,
            owner_id,
            warranty.get("appliance_id"),
            appliance_cache,
        ):
            continue

        starts_on = _as_date(warranty["starts_on"])
        expires_on = _as_date(warranty["expires_on"])
        if (
            derive_status(starts_on, expires_on, today)
            != WarrantyStatus.EXPIRING_SOON
        ):
            continue
        if (expires_on - today).days > WARRANTY_EXPIRY_WINDOW_DAYS:
            continue

        days_until_expiry = (expires_on - today).days
        when = (
            "today"
            if days_until_expiry == 0
            else f"in {days_until_expiry} day"
            + ("" if days_until_expiry == 1 else "s")
        )
        source_id = str(warranty["_id"])
        yield {
            "type": NotificationType.WARRANTY_EXPIRY.value,
            "title": "Warranty expiring soon",
            "message": (
                f'"{warranty["provider_name"]}" warranty expires {when} '
                f"({expires_on.isoformat()})."
            ),
            "source_type": NotificationSourceType.WARRANTY.value,
            "source_id": source_id,
            "dedup_key": f"warranty:{source_id}:expiry_30d",
        }


def generate_reminders(
    notification_repo: NotificationRepository,
    maintenance_repo: MaintenanceRepository,
    warranty_repo: WarrantyRepository,
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    *,
    today: date | None = None,
) -> int:
    """Create any missing eligible reminders for one owner; return new count.

    Generation is claimed at most once per owner per UTC day. Repeated
    requests return 0 without rescanning owner records; a failed generation
    releases its claim so a later retry can recover the same day. Individual
    reminder writes remain idempotent through their dedup keys.
    """
    target_day = today or today_utc()
    day_key = target_day.isoformat()
    if not notification_repo.claim_daily_generation(owner_id, day_key):
        return 0
    created = 0
    try:
        for payload in _reminder_payloads(
            owner_id,
            maintenance_repo,
            warranty_repo,
            appliance_repo,
            today=target_day,
        ):
            _, was_created = notification_repo.create_if_absent(owner_id, payload)
            if was_created:
                created += 1
    except Exception:
        notification_repo.release_daily_generation(owner_id, day_key)
        raise
    return created


def list_notifications(
    repo: NotificationRepository,
    owner_id: ObjectId,
    *,
    skip: int,
    limit: int,
    search: str | None = None,
    unread: bool | None = None,
    notification_type: str | None = None,
) -> tuple[list[dict[str, Any]], int]:
    return repo.list_by_owner(
        owner_id,
        skip=skip,
        limit=limit,
        search=search,
        unread=unread,
        notification_type=notification_type,
    )


def unread_count(repo: NotificationRepository, owner_id: ObjectId) -> int:
    return repo.count_unread(owner_id)


def mark_read(
    repo: NotificationRepository, owner_id: ObjectId, notification_id: ObjectId
) -> dict[str, Any]:
    document = repo.mark_read(owner_id, notification_id)
    if document is None:
        raise _not_found()
    return document


def mark_all_read(repo: NotificationRepository, owner_id: ObjectId) -> int:
    return repo.mark_all_read(owner_id)


def serialize_notification(document: dict[str, Any]) -> NotificationResponse:
    return NotificationResponse(
        id=str(document["_id"]),
        type=NotificationType(document["type"]),
        title=document["title"],
        message=document["message"],
        source_type=NotificationSourceType(document["source_type"]),
        source_id=str(document["source_id"]),
        dedup_key=document["dedup_key"],
        is_read=bool(document.get("is_read", False)),
        read_at=document.get("read_at"),
        created_at=document["created_at"],
        updated_at=document["updated_at"],
    )
