"""Technician directory routes: public read, admin-managed writes."""

from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.core.deps import (
    get_audit_repository,
    get_current_user,
    get_technician_repository,
    require_admin,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.db.collections import TECHNICIANS
from app.repositories.audit import AuditRepository
from app.repositories.technicians import TechnicianRepository
from app.schemas.appliances import ApplianceCategory
from app.schemas.common import Page, PaginationParams, build_page
from app.schemas.technicians import (
    TechnicianCreate,
    TechnicianResponse,
    TechnicianUpdate,
)
from app.services.technician_service import (
    archive_technician,
    create_technician,
    get_technician,
    list_technicians,
    serialize_technician,
    update_technician,
)

# Any authenticated user may read the directory (active entries only).
public_router = APIRouter(
    prefix="/technicians",
    tags=["technicians"],
    dependencies=[Depends(get_current_user)],
)

# Only DB-role admins may manage entries.
admin_router = APIRouter(
    prefix="/admin/technicians",
    tags=["admin-technicians"],
    dependencies=[Depends(require_admin)],
)


def _parse_id(value: str) -> ObjectId:
    if not is_valid_object_id(value):
        raise ApiError(ErrorCode.NOT_FOUND, "Technician not found.", status_code=404)
    return parse_object_id(value)


class TechnicianListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        category: ApplianceCategory | None = Query(default=None),
        service_area: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.category = category
        self.service_area = service_area


class AdminTechnicianListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        is_active: bool | None = Query(default=None),
        category: ApplianceCategory | None = Query(default=None),
        service_area: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.is_active = is_active
        self.category = category
        self.service_area = service_area


@public_router.get("", response_model=Page[TechnicianResponse])
def list_public(
    params: TechnicianListParams = Depends(),
    repo: TechnicianRepository = Depends(get_technician_repository),
) -> Page[TechnicianResponse]:
    documents, total = list_technicians(
        repo,
        active=True,
        category=params.category.value if params.category else None,
        service_area=params.service_area,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
    )
    items = [serialize_technician(document) for document in documents]
    return build_page(items, total, params.pagination)


@public_router.get("/{technician_id}", response_model=TechnicianResponse)
def read_public(
    technician_id: str,
    repo: TechnicianRepository = Depends(get_technician_repository),
) -> TechnicianResponse:
    document = get_technician(repo, _parse_id(technician_id), active_only=True)
    return serialize_technician(document)


@admin_router.post("", response_model=TechnicianResponse, status_code=201)
def create(
    payload: TechnicianCreate,
    user: dict[str, Any] = Depends(require_admin),
    repo: TechnicianRepository = Depends(get_technician_repository),
    audit_repo: AuditRepository = Depends(get_audit_repository),
) -> TechnicianResponse:
    document = create_technician(repo, user["_id"], payload)
    audit_repo.record(
        actor=user,
        action="admin.technician.create",
        target_collection=TECHNICIANS,
        target_id=document["_id"],
    )
    return serialize_technician(document)


@admin_router.get("", response_model=Page[TechnicianResponse])
def list_admin(
    params: AdminTechnicianListParams = Depends(),
    repo: TechnicianRepository = Depends(get_technician_repository),
) -> Page[TechnicianResponse]:
    documents, total = list_technicians(
        repo,
        active=params.is_active,
        category=params.category.value if params.category else None,
        service_area=params.service_area,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
    )
    items = [serialize_technician(document) for document in documents]
    return build_page(items, total, params.pagination)


@admin_router.get("/{technician_id}", response_model=TechnicianResponse)
def read_admin(
    technician_id: str,
    repo: TechnicianRepository = Depends(get_technician_repository),
) -> TechnicianResponse:
    document = get_technician(repo, _parse_id(technician_id))
    return serialize_technician(document)


@admin_router.put("/{technician_id}", response_model=TechnicianResponse)
def update(
    technician_id: str,
    payload: TechnicianUpdate,
    user: dict[str, Any] = Depends(require_admin),
    repo: TechnicianRepository = Depends(get_technician_repository),
    audit_repo: AuditRepository = Depends(get_audit_repository),
) -> TechnicianResponse:
    document = update_technician(repo, _parse_id(technician_id), payload)
    audit_repo.record(
        actor=user,
        action="admin.technician.update",
        target_collection=TECHNICIANS,
        target_id=document["_id"],
        metadata={"fields": sorted(payload.model_dump(exclude_unset=True).keys())},
    )
    return serialize_technician(document)


@admin_router.post("/{technician_id}/archive", response_model=TechnicianResponse)
def archive(
    technician_id: str,
    user: dict[str, Any] = Depends(require_admin),
    repo: TechnicianRepository = Depends(get_technician_repository),
    audit_repo: AuditRepository = Depends(get_audit_repository),
) -> TechnicianResponse:
    document = archive_technician(repo, _parse_id(technician_id))
    audit_repo.record(
        actor=user,
        action="admin.technician.archive",
        target_collection=TECHNICIANS,
        target_id=document["_id"],
    )
    return serialize_technician(document)


@admin_router.delete("/{technician_id}", response_model=TechnicianResponse)
def archive_via_delete(
    technician_id: str,
    user: dict[str, Any] = Depends(require_admin),
    repo: TechnicianRepository = Depends(get_technician_repository),
    audit_repo: AuditRepository = Depends(get_audit_repository),
) -> TechnicianResponse:
    """Contract-compatible soft archive (`DELETE` never hard-deletes)."""
    document = archive_technician(repo, _parse_id(technician_id))
    audit_repo.record(
        actor=user,
        action="admin.technician.archive",
        target_collection=TECHNICIANS,
        target_id=document["_id"],
    )
    return serialize_technician(document)
