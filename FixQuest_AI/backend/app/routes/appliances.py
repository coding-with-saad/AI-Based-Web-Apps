"""Owner-scoped appliance inventory routes."""

from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.core.deps import get_appliance_repository, get_current_user
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.schemas.appliances import (
    ApplianceCategory,
    ApplianceCreate,
    ApplianceDeleteResponse,
    ApplianceResponse,
    ApplianceStatus,
    ApplianceUpdate,
)
from app.schemas.common import Page, PaginationParams, build_page
from app.services.appliance_service import (
    create_appliance,
    delete_appliance,
    get_appliance,
    serialize_appliance,
    update_appliance,
)

router = APIRouter(prefix="/appliances", tags=["appliances"])


def _parse_id(value: str) -> ObjectId:
    """Invalid/unknown ids are reported as not-found (no existence leak)."""
    if not is_valid_object_id(value):
        raise ApiError(ErrorCode.NOT_FOUND, "Appliance not found.", status_code=404)
    return parse_object_id(value)


class ApplianceListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        category: ApplianceCategory | None = Query(default=None),
        status: ApplianceStatus | None = Query(default=None),
        search: str | None = Query(default=None, max_length=100),
    ) -> None:
        self.pagination = pagination
        self.category = category
        self.status = status
        self.search = search


@router.post("", response_model=ApplianceResponse, status_code=201)
def create(
    payload: ApplianceCreate,
    user: dict[str, Any] = Depends(get_current_user),
    repo: ApplianceRepository = Depends(get_appliance_repository),
) -> ApplianceResponse:
    document = create_appliance(repo, user["_id"], payload)
    return serialize_appliance(document)


@router.get("", response_model=Page[ApplianceResponse])
def list_items(
    params: ApplianceListParams = Depends(),
    user: dict[str, Any] = Depends(get_current_user),
    repo: ApplianceRepository = Depends(get_appliance_repository),
) -> Page[ApplianceResponse]:
    status_value = (params.status or ApplianceStatus.ACTIVE).value
    documents, total = repo.list_by_owner(
        user["_id"],
        category=params.category.value if params.category else None,
        status=status_value,
        search=params.search,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
    )
    items = [serialize_appliance(document) for document in documents]
    return build_page(items, total, params.pagination)


@router.get("/{appliance_id}", response_model=ApplianceResponse)
def read(
    appliance_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: ApplianceRepository = Depends(get_appliance_repository),
) -> ApplianceResponse:
    document = get_appliance(repo, user["_id"], _parse_id(appliance_id))
    return serialize_appliance(document)


@router.put("/{appliance_id}", response_model=ApplianceResponse)
def update(
    appliance_id: str,
    payload: ApplianceUpdate,
    user: dict[str, Any] = Depends(get_current_user),
    repo: ApplianceRepository = Depends(get_appliance_repository),
) -> ApplianceResponse:
    document = update_appliance(repo, user["_id"], _parse_id(appliance_id), payload)
    return serialize_appliance(document)


@router.delete("/{appliance_id}", response_model=ApplianceDeleteResponse)
def delete(
    appliance_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: ApplianceRepository = Depends(get_appliance_repository),
) -> ApplianceDeleteResponse:
    document = delete_appliance(repo, user["_id"], _parse_id(appliance_id))
    return ApplianceDeleteResponse(
        id=str(document["_id"]),
        status=ApplianceStatus(document["status"]),
    )
