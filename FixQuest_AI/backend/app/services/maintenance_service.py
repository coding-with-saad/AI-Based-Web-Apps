"""Maintenance planner business logic (owner-scoped)."""

from __future__ import annotations

import calendar
import hashlib
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from bson import ObjectId

from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.core.time import utcnow
from app.repositories.appliances import ApplianceRepository
from app.repositories.maintenance import MaintenanceRepository
from app.schemas.appliances import ApplianceCategory
from app.schemas.maintenance import (
    MaintenanceCreate,
    MaintenanceResponse,
    MaintenanceSnoozeRequest,
    MaintenanceStatus,
    MaintenanceTemplateResponse,
    MaintenanceUpdate,
    Recurrence,
    today_utc,
)

UPCOMING_WINDOW_DAYS = 7
SNOOZE_DEFAULT_DAYS = 7

_TEMPLATES: list[MaintenanceTemplateResponse] = [
    MaintenanceTemplateResponse(
        id="ac-filter",
        category=ApplianceCategory.AIR_CONDITIONER,
        title="Clean or replace the AC filter",
        description="Power off the unit, rinse or replace the filter, and let it dry fully before reinstalling.",
        recurrence=Recurrence.QUARTERLY,
        default_offset_days=0,
    ),
    MaintenanceTemplateResponse(
        id="ac-coil",
        category=ApplianceCategory.AIR_CONDITIONER,
        title="Inspect AC coils and drain line",
        description="Check visible coils for dust build-up and confirm the condensate drain is clear.",
        recurrence=Recurrence.SEMI_ANNUAL,
        default_offset_days=30,
    ),
    MaintenanceTemplateResponse(
        id="fridge-coil",
        category=ApplianceCategory.REFRIGERATOR,
        title="Clean refrigerator condenser coils",
        description="Unplug the fridge, vacuum visible coils, and check door seals for wear.",
        recurrence=Recurrence.SEMI_ANNUAL,
        default_offset_days=0,
    ),
    MaintenanceTemplateResponse(
        id="fridge-filter",
        category=ApplianceCategory.REFRIGERATOR,
        title="Replace refrigerator water filter",
        description="Replace the filter cartridge and flush the dispenser according to the manual.",
        recurrence=Recurrence.SEMI_ANNUAL,
        default_offset_days=0,
    ),
    MaintenanceTemplateResponse(
        id="washer-drum",
        category=ApplianceCategory.WASHING_MACHINE,
        title="Clean washing machine drum and seal",
        description="Run a cleaning cycle and wipe the door seal and detergent drawer.",
        recurrence=Recurrence.MONTHLY,
        default_offset_days=0,
    ),
    MaintenanceTemplateResponse(
        id="washer-hose",
        category=ApplianceCategory.WASHING_MACHINE,
        title="Inspect washing machine hoses",
        description="Check inlet and drain hoses for leaks, cracks, or loose connections.",
        recurrence=Recurrence.ANNUAL,
        default_offset_days=60,
    ),
    MaintenanceTemplateResponse(
        id="electronics-dust",
        category=ApplianceCategory.ELECTRONICS,
        title="Dust electronics and check cables",
        description="Power down, dust vents, and inspect cables and plugs for damage.",
        recurrence=Recurrence.SEMI_ANNUAL,
        default_offset_days=0,
    ),
    MaintenanceTemplateResponse(
        id="electronics-surge",
        category=ApplianceCategory.ELECTRONICS,
        title="Test surge protection",
        description="Check surge protector indicators and replace if no longer protecting.",
        recurrence=Recurrence.ANNUAL,
        default_offset_days=30,
    ),
    MaintenanceTemplateResponse(
        id="other-inspection",
        category=ApplianceCategory.OTHER,
        title="General appliance inspection",
        description="Check visible condition, vents, and power cords for the appliance.",
        recurrence=Recurrence.ANNUAL,
        default_offset_days=0,
    ),
]


def list_templates(category: str | None = None) -> list[MaintenanceTemplateResponse]:
    if category:
        return [item for item in _TEMPLATES if item.category.value == category]
    return list(_TEMPLATES)

RECURRENCE_MONTHS: dict[str, int] = {
    Recurrence.MONTHLY.value: 1,
    Recurrence.QUARTERLY.value: 3,
    Recurrence.SEMI_ANNUAL.value: 6,
    Recurrence.ANNUAL.value: 12,
}


def add_months(value: date, months: int) -> date:
    """Add calendar months, clamping the day to the target month's length."""
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _date_to_utc_midnight(value: date) -> datetime:
    return datetime.combine(value, time.min, tzinfo=timezone.utc)


def _as_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    raise TypeError("Expected a date or datetime for due_date.")


def _not_found(message: str = "Maintenance task not found.") -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, message, status_code=404)


def _conflict(message: str) -> ApiError:
    return ApiError(ErrorCode.CONFLICT, message, status_code=409)


def serialize_task(document: dict[str, Any]) -> MaintenanceResponse:
    due = _as_date(document["due_date"])
    today = today_utc()
    days_until_due = (due - today).days
    status = MaintenanceStatus(document.get("status", MaintenanceStatus.PENDING.value))
    is_open = status == MaintenanceStatus.PENDING

    return MaintenanceResponse(
        id=str(document["_id"]),
        appliance_id=(
            str(document["appliance_id"]) if document.get("appliance_id") else None
        ),
        title=document["title"],
        description=document.get("description"),
        category=document.get("category"),
        due_date=due,
        recurrence=Recurrence(document.get("recurrence", Recurrence.NONE.value)),
        status=status,
        completed_at=document.get("completed_at"),
        is_overdue=is_open and days_until_due < 0,
        is_upcoming=is_open and 0 <= days_until_due <= UPCOMING_WINDOW_DAYS,
        days_until_due=days_until_due,
        created_at=document["created_at"],
        updated_at=document["updated_at"],
    )


def _resolve_appliance(
    appliance_repo: ApplianceRepository, owner_id: ObjectId, value: str | None
) -> ObjectId | None:
    if value is None:
        return None
    if not is_valid_object_id(value):
        raise _not_found("Appliance not found.")
    appliance_id = parse_object_id(value)
    if appliance_repo.get_by_id(owner_id, appliance_id) is None:
        raise _not_found("Appliance not found.")
    return appliance_id


def create_task(
    repo: MaintenanceRepository,
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    payload: MaintenanceCreate,
) -> dict[str, Any]:
    data = payload.model_dump()
    data["appliance_id"] = _resolve_appliance(appliance_repo, owner_id, payload.appliance_id)
    data["category"] = payload.category.value if payload.category else None
    data["due_date"] = _date_to_utc_midnight(payload.due_date)
    data["recurrence"] = payload.recurrence.value
    data["status"] = MaintenanceStatus.PENDING.value
    data["completed_at"] = None
    data.pop("next_task_id", None)
    return repo.create(owner_id, data)


def get_task(
    repo: MaintenanceRepository, owner_id: ObjectId, task_id: ObjectId
) -> dict[str, Any]:
    document = repo.get_by_id(owner_id, task_id)
    if document is None:
        raise _not_found()
    return document


def list_tasks(
    repo: MaintenanceRepository,
    owner_id: ObjectId,
    *,
    status: str | None,
    appliance_id: ObjectId | None,
    due_before: date | None,
    skip: int,
    limit: int,
    search: str | None = None,
) -> tuple[list[dict[str, Any]], int]:
    due_limit = _date_to_utc_midnight(due_before) if due_before is not None else None
    return repo.list_by_owner(
        owner_id,
        status=status,
        appliance_id=appliance_id,
        due_before=due_limit,
        skip=skip,
        limit=limit,
        search=search,
    )


def _deterministic_occurrence_id(
    owner_id: ObjectId,
    parent_id: ObjectId,
    next_due: date,
    recurrence: str,
) -> ObjectId:
    seed = f"{owner_id}|{parent_id}|{next_due.isoformat()}|{recurrence}"
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:24]
    return ObjectId(digest)


def _maybe_spawn_next_occurrence(
    repo: MaintenanceRepository, owner_id: ObjectId, document: dict[str, Any]
) -> dict[str, Any]:
    """Create the next pending occurrence once, when a recurring task completes.

    The child document id is derived deterministically from the parent task and
    target due date, so retries and concurrent completion attempts resolve to
    the same child record instead of duplicating it. This is scheduling only;
    no notification is sent.
    """
    if document.get("status") != MaintenanceStatus.COMPLETED.value:
        return document
    if document.get("next_task_id"):
        return document
    recurrence = document.get("recurrence", Recurrence.NONE.value)
    if recurrence not in RECURRENCE_MONTHS:
        return document

    next_due = add_months(_as_date(document["due_date"]), RECURRENCE_MONTHS[recurrence])
    next_id = _deterministic_occurrence_id(
        owner_id, document["_id"], next_due, recurrence
    )
    next_document = repo.create(
        owner_id,
        {
            "appliance_id": document.get("appliance_id"),
            "title": document["title"],
            "description": document.get("description"),
            "category": document.get("category"),
            "due_date": _date_to_utc_midnight(next_due),
            "recurrence": recurrence,
            "status": MaintenanceStatus.PENDING.value,
            "completed_at": None,
            "spawned_from_task_id": document["_id"],
        },
        document_id=next_id,
    )
    repo.set_next_task_id(owner_id, document["_id"], next_document["_id"])
    return repo.get_by_id(owner_id, document["_id"]) or document


def _apply_status(
    repo: MaintenanceRepository,
    owner_id: ObjectId,
    document: dict[str, Any],
    status: MaintenanceStatus,
    *,
    spawn_next: bool = False,
) -> dict[str, Any]:
    updates: dict[str, Any] = {"status": status.value}
    if status == MaintenanceStatus.COMPLETED:
        updates["completed_at"] = document.get("completed_at") or utcnow()
    else:
        updates["completed_at"] = None

    updated = repo.update_by_owner(owner_id, document["_id"], updates)
    if updated is None:
        raise _not_found()
    if spawn_next:
        return _maybe_spawn_next_occurrence(repo, owner_id, updated)
    return updated


def update_task(
    repo: MaintenanceRepository,
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    task_id: ObjectId,
    payload: MaintenanceUpdate,
) -> dict[str, Any]:
    document = get_task(repo, owner_id, task_id)
    updates = payload.model_dump(exclude_unset=True)

    if "appliance_id" in updates:
        updates["appliance_id"] = _resolve_appliance(
            appliance_repo, owner_id, payload.appliance_id
        )
    if "category" in updates:
        updates["category"] = payload.category.value if payload.category else None
    if "due_date" in updates:
        updates["due_date"] = _date_to_utc_midnight(payload.due_date)
    if "recurrence" in updates:
        updates["recurrence"] = payload.recurrence.value
    if "status" in updates:
        new_status = payload.status
        updates["status"] = new_status.value
        if new_status == MaintenanceStatus.COMPLETED:
            updates["completed_at"] = document.get("completed_at") or utcnow()
        else:
            updates["completed_at"] = None

    updated = repo.update_by_owner(owner_id, task_id, updates)
    if updated is None:
        raise _not_found()
    # Editing status does not auto-create the next occurrence; only the
    # explicit `/complete` action schedules recurrence.
    return updated


def complete_task(
    repo: MaintenanceRepository, owner_id: ObjectId, task_id: ObjectId
) -> dict[str, Any]:
    document = get_task(repo, owner_id, task_id)
    if document.get("status") == MaintenanceStatus.COMPLETED.value:
        raise _conflict("Maintenance task is already completed.")
    if document.get("status") == MaintenanceStatus.SKIPPED.value:
        raise _conflict("A skipped task must be reopened before completion.")
    return _apply_status(
        repo, owner_id, document, MaintenanceStatus.COMPLETED, spawn_next=True
    )


def snooze_task(
    repo: MaintenanceRepository,
    owner_id: ObjectId,
    task_id: ObjectId,
    payload: MaintenanceSnoozeRequest,
) -> dict[str, Any]:
    """Reschedule a pending task, defaulting to a 7-day snooze."""
    document = get_task(repo, owner_id, task_id)
    if document.get("status") == MaintenanceStatus.COMPLETED.value:
        raise _conflict("Completed tasks cannot be snoozed.")
    if document.get("status") == MaintenanceStatus.SKIPPED.value:
        raise _conflict("Skipped tasks must be reopened before snoozing.")
    today = today_utc()
    target = payload.due_date or (today + timedelta(days=SNOOZE_DEFAULT_DAYS))
    if target < today:
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            "due_date cannot be in the past.",
            status_code=422,
            details=[
                {
                    "field": "due_date",
                    "message": "Choose today or a future date.",
                }
            ],
        )
    updated = repo.update_by_owner(
        owner_id,
        task_id,
        {
            "due_date": _date_to_utc_midnight(target),
            "status": MaintenanceStatus.PENDING.value,
            "completed_at": None,
        },
    )
    if updated is None:
        raise _not_found()
    return updated


def delete_task(
    repo: MaintenanceRepository, owner_id: ObjectId, task_id: ObjectId
) -> None:
    if not repo.delete_by_owner(owner_id, task_id):
        raise _not_found()
