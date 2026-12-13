"""Technician directory business logic (admin-managed, informational only)."""

from __future__ import annotations

from typing import Any

from bson import ObjectId

from app.core.errors import ApiError, ErrorCode
from app.core.time import utcnow
from app.repositories.technicians import TechnicianRepository
from app.schemas.appliances import ApplianceCategory
from app.schemas.technicians import (
    DEMO_NOTICE,
    TechnicianCreate,
    TechnicianResponse,
    TechnicianUpdate,
    VerificationStatus,
)


def _not_found() -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, "Technician not found.", status_code=404)


def serialize_technician(document: dict[str, Any]) -> TechnicianResponse:
    is_demo = bool(document.get("is_demo", False))
    return TechnicianResponse(
        id=str(document["_id"]),
        name=document["name"],
        business_name=document.get("business_name"),
        service_categories=[
            ApplianceCategory(value) for value in document.get("service_categories", [])
        ],
        service_area=document["service_area"],
        contact_phone=document.get("contact_phone"),
        contact_email=document.get("contact_email"),
        description=document.get("description"),
        verification_status=VerificationStatus(
            document.get("verification_status", VerificationStatus.UNVERIFIED.value)
        ),
        verified_at=document.get("verified_at"),
        is_active=bool(document.get("is_active", True)),
        is_demo=is_demo,
        demo_notice=DEMO_NOTICE if is_demo else None,
        archived_at=document.get("archived_at"),
        created_at=document["created_at"],
        updated_at=document["updated_at"],
    )


def create_technician(
    repo: TechnicianRepository,
    created_by: ObjectId | None,
    payload: TechnicianCreate,
    *,
    is_demo: bool = False,
    seed_key: str | None = None,
) -> dict[str, Any]:
    verification = payload.verification_status
    data = {
        "name": payload.name,
        "business_name": payload.business_name,
        "service_categories": [value.value for value in payload.service_categories],
        "service_area": payload.service_area,
        "contact_phone": payload.contact_phone,
        "contact_email": str(payload.contact_email) if payload.contact_email else None,
        "description": payload.description,
        "verification_status": verification.value,
        "verified_at": (
            utcnow() if verification == VerificationStatus.VERIFIED else None
        ),
        "is_active": True,
        "archived_at": None,
        "is_demo": is_demo,
        "seed_key": seed_key,
    }
    return repo.create(created_by, data)


def get_technician(
    repo: TechnicianRepository,
    technician_id: ObjectId,
    *,
    active_only: bool = False,
) -> dict[str, Any]:
    document = repo.get_by_id(technician_id, active_only=active_only)
    if document is None:
        raise _not_found()
    return document


def list_technicians(
    repo: TechnicianRepository,
    *,
    active: bool | None,
    category: str | None,
    service_area: str | None,
    skip: int,
    limit: int,
) -> tuple[list[dict[str, Any]], int]:
    return repo.list_technicians(
        active=active,
        category=category,
        service_area=service_area,
        skip=skip,
        limit=limit,
    )


def update_technician(
    repo: TechnicianRepository,
    technician_id: ObjectId,
    payload: TechnicianUpdate,
) -> dict[str, Any]:
    document = get_technician(repo, technician_id)
    updates = payload.model_dump(exclude_unset=True)

    if "service_categories" in updates and payload.service_categories is not None:
        updates["service_categories"] = [
            value.value for value in payload.service_categories
        ]
    if "contact_email" in updates:
        updates["contact_email"] = (
            str(payload.contact_email) if payload.contact_email else None
        )
    if "verification_status" in updates and payload.verification_status is not None:
        updates["verification_status"] = payload.verification_status.value
        if payload.verification_status == VerificationStatus.VERIFIED:
            updates["verified_at"] = document.get("verified_at") or utcnow()
        else:
            updates["verified_at"] = None
    if "is_active" in updates and payload.is_active is not None:
        if payload.is_active:
            updates["is_active"] = True
            updates["archived_at"] = None
        else:
            updates["is_active"] = False
            updates["archived_at"] = document.get("archived_at") or utcnow()

    updated = repo.update(technician_id, updates)
    if updated is None:
        raise _not_found()
    return updated


def archive_technician(
    repo: TechnicianRepository, technician_id: ObjectId
) -> dict[str, Any]:
    """Archive (soft-hide) a directory entry. Idempotent."""
    document = get_technician(repo, technician_id)
    if not bool(document.get("is_active", True)):
        return document
    updated = repo.update(
        technician_id, {"is_active": False, "archived_at": utcnow()}
    )
    if updated is None:
        raise _not_found()
    return updated


_DEMO_SEEDS: tuple[dict[str, Any], ...] = (
    {
        "seed_key": "demo-air-care",
        "name": "Demo AirCare Collective (Fictional)",
        "business_name": "Demo AirCare (Fictional)",
        "service_categories": [ApplianceCategory.AIR_CONDITIONER],
        "service_area": "Demo Region (fictional)",
        "contact_email": "demo-air@example.com",
        "description": (
            "Fictional demo listing for UI preview only. Not a real provider; no "
            "certification, availability, or pricing is claimed."
        ),
    },
    {
        "seed_key": "demo-fridge-fixers",
        "name": "Demo Fridge Fixers (Fictional)",
        "business_name": "Demo Fridge Fixers (Fictional)",
        "service_categories": [ApplianceCategory.REFRIGERATOR],
        "service_area": "Demo Region (fictional)",
        "contact_email": "demo-fridge@example.com",
        "description": (
            "Fictional demo listing for UI preview only. Not a real provider; no "
            "certification, availability, or pricing is claimed."
        ),
    },
    {
        "seed_key": "demo-laundry-lab",
        "name": "Demo Laundry Lab (Fictional)",
        "business_name": "Demo Laundry Lab (Fictional)",
        "service_categories": [ApplianceCategory.WASHING_MACHINE],
        "service_area": "Demo Region (fictional)",
        "contact_email": "demo-laundry@example.com",
        "description": (
            "Fictional demo listing for UI preview only. Not a real provider; no "
            "certification, availability, or pricing is claimed."
        ),
    },
)


def seed_demo_technicians(repo: TechnicianRepository) -> list[dict[str, Any]]:
    """Idempotently seed clearly fictional demo entries (unverified, active)."""
    seeded: list[dict[str, Any]] = []
    for item in _DEMO_SEEDS:
        existing = repo.get_by_seed_key(item["seed_key"])
        if existing is not None:
            seeded.append(existing)
            continue
        payload = TechnicianCreate(
            name=item["name"],
            business_name=item["business_name"],
            service_categories=list(item["service_categories"]),
            service_area=item["service_area"],
            contact_email=item["contact_email"],
            description=item["description"],
            verification_status=VerificationStatus.UNVERIFIED,
        )
        seeded.append(
            create_technician(
                repo,
                None,
                payload,
                is_demo=True,
                seed_key=item["seed_key"],
            )
        )
    return seeded
