"""Warranty business logic (owner-scoped, derived status)."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from typing import Any

from bson import ObjectId

from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.warranties import WarrantyRepository
from app.schemas.diagnoses import ApplianceSnapshot
from app.schemas.warranties import (
    WarrantyCreate,
    WarrantyResponse,
    WarrantyStatus,
    WarrantyUpdate,
    today_utc,
)

EXPIRING_WINDOW_DAYS = 30


def _date_to_utc_midnight(value: date) -> datetime:
    return datetime.combine(value, time.min, tzinfo=timezone.utc)


def _as_date(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    raise TypeError("Expected a date or datetime.")


def _not_found(message: str = "Warranty not found.") -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, message, status_code=404)


def _invalid_range() -> ApiError:
    return ApiError(
        ErrorCode.VALIDATION_ERROR,
        "expires_on must be on or after starts_on.",
        status_code=422,
        details=[
            {
                "field": "expires_on",
                "message": "Must be on or after starts_on.",
            }
        ],
    )


def derive_status(starts_on: date, expires_on: date, today: date | None = None) -> WarrantyStatus:
    """Derive status server-side; client-supplied status is never trusted."""
    today = today or today_utc()
    if starts_on > today:
        return WarrantyStatus.NOT_STARTED
    if expires_on < today:
        return WarrantyStatus.EXPIRED
    if (expires_on - today).days <= EXPIRING_WINDOW_DAYS:
        return WarrantyStatus.EXPIRING_SOON
    return WarrantyStatus.ACTIVE


def serialize_warranty(document: dict[str, Any]) -> WarrantyResponse:
    starts_on = _as_date(document["starts_on"])
    expires_on = _as_date(document["expires_on"])
    snapshot = document.get("appliance_snapshot")
    metadata = document.get("document_metadata")

    return WarrantyResponse(
        id=str(document["_id"]),
        appliance_id=(
            str(document["appliance_id"]) if document.get("appliance_id") else None
        ),
        appliance_snapshot=ApplianceSnapshot(**snapshot) if snapshot else None,
        provider_name=document["provider_name"],
        policy_number=document.get("policy_number"),
        coverage_summary=document.get("coverage_summary"),
        starts_on=starts_on,
        expires_on=expires_on,
        status=derive_status(starts_on, expires_on),
        days_until_expiry=(expires_on - today_utc()).days,
        document=metadata,
        document_upload_available=False,
        created_at=document["created_at"],
        updated_at=document["updated_at"],
    )


def _resolve_appliance(
    appliance_repo: ApplianceRepository, owner_id: ObjectId, value: str | None
) -> tuple[ObjectId | None, dict[str, Any] | None]:
    if value is None:
        return None, None
    if not is_valid_object_id(value):
        raise _not_found("Appliance not found.")
    appliance_id = parse_object_id(value)
    appliance = appliance_repo.get_by_id(owner_id, appliance_id)
    if appliance is None:
        raise _not_found("Appliance not found.")
    snapshot = {
        "name": appliance["name"],
        "category": appliance["category"],
        "brand": appliance.get("brand"),
        "model": appliance.get("model"),
    }
    return appliance_id, snapshot


def create_warranty(
    repo: WarrantyRepository,
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    payload: WarrantyCreate,
) -> dict[str, Any]:
    appliance_id, snapshot = _resolve_appliance(
        appliance_repo, owner_id, payload.appliance_id
    )
    data = {
        "appliance_id": appliance_id,
        "appliance_snapshot": snapshot,
        "provider_name": payload.provider_name,
        "policy_number": payload.policy_number,
        "coverage_summary": payload.coverage_summary,
        "starts_on": _date_to_utc_midnight(payload.starts_on),
        "expires_on": _date_to_utc_midnight(payload.expires_on),
        "document_metadata": (
            payload.document.model_dump() if payload.document is not None else None
        ),
    }
    return repo.create(owner_id, data)


def get_warranty(
    repo: WarrantyRepository, owner_id: ObjectId, warranty_id: ObjectId
) -> dict[str, Any]:
    document = repo.get_by_id(owner_id, warranty_id)
    if document is None:
        raise _not_found()
    return document


def list_warranties(
    repo: WarrantyRepository,
    owner_id: ObjectId,
    *,
    appliance_id: ObjectId | None,
    expiring_before: date | None,
    skip: int,
    limit: int,
    status: WarrantyStatus | None = None,
    search: str | None = None,
) -> tuple[list[dict[str, Any]], int]:
    expiry_limit = (
        _date_to_utc_midnight(expiring_before) if expiring_before is not None else None
    )
    return repo.list_by_owner(
        owner_id,
        appliance_id=appliance_id,
        expiring_before=expiry_limit,
        skip=skip,
        limit=limit,
        status=status.value if status else None,
        today=today_utc(),
        search=search,
    )


def update_warranty(
    repo: WarrantyRepository,
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    warranty_id: ObjectId,
    payload: WarrantyUpdate,
) -> dict[str, Any]:
    document = get_warranty(repo, owner_id, warranty_id)
    updates = payload.model_dump(exclude_unset=True)

    if "appliance_id" in updates:
        appliance_id, snapshot = _resolve_appliance(
            appliance_repo, owner_id, payload.appliance_id
        )
        updates["appliance_id"] = appliance_id
        updates["appliance_snapshot"] = snapshot
    if "starts_on" in updates:
        updates["starts_on"] = _date_to_utc_midnight(payload.starts_on)
    if "expires_on" in updates:
        updates["expires_on"] = _date_to_utc_midnight(payload.expires_on)
    if "document" in updates:
        updates.pop("document")
        updates["document_metadata"] = (
            payload.document.model_dump() if payload.document is not None else None
        )

    starts_on = _as_date(updates.get("starts_on", document["starts_on"]))
    expires_on = _as_date(updates.get("expires_on", document["expires_on"]))
    if expires_on < starts_on:
        raise _invalid_range()

    updated = repo.update_by_owner(owner_id, warranty_id, updates)
    if updated is None:
        raise _not_found()
    return updated


def delete_warranty(
    repo: WarrantyRepository, owner_id: ObjectId, warranty_id: ObjectId
) -> None:
    if not repo.delete_by_owner(owner_id, warranty_id):
        raise _not_found()
