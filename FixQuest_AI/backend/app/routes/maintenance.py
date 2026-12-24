"""Owner-scoped maintenance planner routes."""

from datetime import date
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query, Response

from app.core.deps import (
    get_appliance_repository,
    get_current_user,
    get_maintenance_repository,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.maintenance import MaintenanceRepository
from app.schemas.common import Page, PaginationParams, build_page
from app.schemas.maintenance import (
    MaintenanceCreate,
    MaintenanceResponse,
    MaintenanceSnoozeRequest,
    MaintenanceStatus,
    MaintenanceTemplateListResponse,
    MaintenanceUpdate,
)
from app.services.maintenance_service import (
    complete_task,
    create_task,
    delete_task,
    get_task,
    list_tasks,
    list_templates,
    serialize_task,
    snooze_task,
    update_task,
)

router = APIRouter(prefix="/maintenance", tags=["maintenance"])


def _parse_id(value: str, message: str = "Maintenance task not found.") -> ObjectId:
    if not is_valid_object_id(value):
        raise ApiError(ErrorCode.NOT_FOUND, message, status_code=404)
    return parse_object_id(value)


def _parse_query_appliance_id(value: str | None) -> ObjectId | None:
    if value is None:
        return None
    if not is_valid_object_id(value):
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            "Invalid appliance_id.",
            status_code=422,
            details=[{"field": "appliance_id", "message": "Invalid ObjectId."}],
        )
    return parse_object_id(value)


class MaintenanceListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        status: MaintenanceStatus | None = Query(default=None),
        appliance_id: str | None = Query(default=None),
        due_before: date | None = Query(default=None),
        search: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.status = status
        self.appliance_id = appliance_id
        self.due_before = due_before
        self.search = search


@router.post("", response_model=MaintenanceResponse, status_code=201)
def create(
    payload: MaintenanceCreate,
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> MaintenanceResponse:
    document = create_task(repo, appliance_repo, user["_id"], payload)
    return serialize_task(document)


@router.get("", response_model=Page[MaintenanceResponse])
def list_items(
    params: MaintenanceListParams = Depends(),
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
) -> Page[MaintenanceResponse]:
    documents, total = list_tasks(
        repo,
        user["_id"],
        status=params.status.value if params.status else None,
        appliance_id=_parse_query_appliance_id(params.appliance_id),
        due_before=params.due_before,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
        search=params.search,
    )
    items = [serialize_task(document) for document in documents]
    return build_page(items, total, params.pagination)


@router.get("/templates", response_model=MaintenanceTemplateListResponse)
def templates(
    category: str | None = Query(default=None),
    user: dict[str, Any] = Depends(get_current_user),
) -> MaintenanceTemplateListResponse:
    if category:
        try:
            from app.schemas.appliances import ApplianceCategory

            ApplianceCategory(category)
        except ValueError:
            raise ApiError(
                ErrorCode.VALIDATION_ERROR,
                "Invalid category.",
                status_code=422,
                details=[{"field": "category", "message": "Unknown category."}],
            ) from None
    return MaintenanceTemplateListResponse(items=list_templates(category))


@router.get("/{task_id}", response_model=MaintenanceResponse)
def read(
    task_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
) -> MaintenanceResponse:
    document = get_task(repo, user["_id"], _parse_id(task_id))
    return serialize_task(document)


@router.put("/{task_id}", response_model=MaintenanceResponse)
def update(
    task_id: str,
    payload: MaintenanceUpdate,
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> MaintenanceResponse:
    document = update_task(
        repo, appliance_repo, user["_id"], _parse_id(task_id), payload
    )
    return serialize_task(document)


@router.post("/{task_id}/complete", response_model=MaintenanceResponse)
def complete(
    task_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
) -> MaintenanceResponse:
    document = complete_task(repo, user["_id"], _parse_id(task_id))
    return serialize_task(document)


@router.post("/{task_id}/snooze", response_model=MaintenanceResponse)
def snooze(
    task_id: str,
    payload: MaintenanceSnoozeRequest,
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
) -> MaintenanceResponse:
    document = snooze_task(
        repo, user["_id"], _parse_id(task_id), payload
    )
    return serialize_task(document)


@router.delete("/{task_id}", status_code=204)
def delete(
    task_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: MaintenanceRepository = Depends(get_maintenance_repository),
) -> Response:
    delete_task(repo, user["_id"], _parse_id(task_id))
    return Response(status_code=204)
