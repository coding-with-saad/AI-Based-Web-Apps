"""Appliance business logic (owner-scoped)."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from typing import Any

from bson import ObjectId

from app.core.errors import ApiError, ErrorCode
from app.repositories.appliances import ApplianceRepository
from app.schemas.appliances import (
    ApplianceCategory,
    ApplianceCreate,
    ApplianceResponse,
    ApplianceStatus,
    ApplianceUpdate,
)


def _date_to_utc_midnight(value: date) -> datetime:
    return datetime.combine(value, time.min, tzinfo=timezone.utc)


def _serialize_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return None


def serialize_appliance(document: dict[str, Any]) -> ApplianceResponse:
    return ApplianceResponse(
        id=str(document["_id"]),
        name=document["name"],
        category=ApplianceCategory(document["category"]),
        brand=document.get("brand"),
        model=document.get("model"),
        serial_number=document.get("serial_number"),
        location=document.get("location"),
        purchase_date=_serialize_date(document.get("purchase_date")),
        notes=document.get("notes"),
        status=ApplianceStatus(document.get("status", "active")),
        created_at=document["created_at"],
        updated_at=document["updated_at"],
    )


def _not_found() -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, "Appliance not found.", status_code=404)


def create_appliance(
    repo: ApplianceRepository, owner_id: ObjectId, payload: ApplianceCreate
) -> dict[str, Any]:
    data = payload.model_dump()
    data["category"] = payload.category.value
    if payload.purchase_date is not None:
        data["purchase_date"] = _date_to_utc_midnight(payload.purchase_date)
    else:
        data["purchase_date"] = None
    return repo.create(owner_id, data)


def get_appliance(
    repo: ApplianceRepository, owner_id: ObjectId, appliance_id: ObjectId
) -> dict[str, Any]:
    document = repo.get_by_id(owner_id, appliance_id)
    if document is None:
        raise _not_found()
    return document


def update_appliance(
    repo: ApplianceRepository,
    owner_id: ObjectId,
    appliance_id: ObjectId,
    payload: ApplianceUpdate,
) -> dict[str, Any]:
    updates = payload.model_dump(exclude_unset=True)

    if "category" in updates and payload.category is not None:
        updates["category"] = payload.category.value
    if "status" in updates and payload.status is not None:
        updates["status"] = payload.status.value
    if "purchase_date" in updates:
        updates["purchase_date"] = (
            _date_to_utc_midnight(payload.purchase_date)
            if payload.purchase_date is not None
            else None
        )

    document = repo.update_by_owner(owner_id, appliance_id, updates)
    if document is None:
        raise _not_found()
    return document


def delete_appliance(
    repo: ApplianceRepository, owner_id: ObjectId, appliance_id: ObjectId
) -> dict[str, Any]:
    """Soft-delete an appliance; history remains available to the owner."""
    document = repo.soft_delete(owner_id, appliance_id)
    if document is None:
        raise _not_found()
    return document
