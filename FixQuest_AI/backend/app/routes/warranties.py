"""Owner-scoped warranty routes (metadata-only documents)."""

from datetime import date
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query, Response

from app.core.deps import (
    get_appliance_repository,
    get_current_user,
    get_warranty_repository,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.warranties import WarrantyRepository
from app.schemas.common import Page, PaginationParams, build_page
from app.schemas.warranties import (
    WarrantyCreate,
    WarrantyResponse,
    WarrantyStatus,
    WarrantyUpdate,
)
from app.services.warranty_service import (
    create_warranty,
    delete_warranty,
    get_warranty,
    list_warranties,
    serialize_warranty,
    update_warranty,
)

router = APIRouter(prefix="/warranties", tags=["warranties"])


def _parse_id(value: str, message: str = "Warranty not found.") -> ObjectId:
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


class WarrantyListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        appliance_id: str | None = Query(default=None),
        expiring_before: date | None = Query(default=None),
        status: WarrantyStatus | None = Query(default=None),
        search: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.appliance_id = appliance_id
        self.expiring_before = expiring_before
        self.status = status
        self.search = search


@router.post("", response_model=WarrantyResponse, status_code=201)
def create(
    payload: WarrantyCreate,
    user: dict[str, Any] = Depends(get_current_user),
    repo: WarrantyRepository = Depends(get_warranty_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> WarrantyResponse:
    document = create_warranty(repo, appliance_repo, user["_id"], payload)
    return serialize_warranty(document)


@router.get("", response_model=Page[WarrantyResponse])
def list_items(
    params: WarrantyListParams = Depends(),
    user: dict[str, Any] = Depends(get_current_user),
    repo: WarrantyRepository = Depends(get_warranty_repository),
) -> Page[WarrantyResponse]:
    documents, total = list_warranties(
        repo,
        user["_id"],
        appliance_id=_parse_query_appliance_id(params.appliance_id),
        expiring_before=params.expiring_before,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
        status=params.status,
        search=params.search,
    )
    items = [serialize_warranty(document) for document in documents]
    return build_page(items, total, params.pagination)


@router.get("/{warranty_id}", response_model=WarrantyResponse)
def read(
    warranty_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: WarrantyRepository = Depends(get_warranty_repository),
) -> WarrantyResponse:
    document = get_warranty(repo, user["_id"], _parse_id(warranty_id))
    return serialize_warranty(document)


@router.put("/{warranty_id}", response_model=WarrantyResponse)
def update(
    warranty_id: str,
    payload: WarrantyUpdate,
    user: dict[str, Any] = Depends(get_current_user),
    repo: WarrantyRepository = Depends(get_warranty_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> WarrantyResponse:
    document = update_warranty(
        repo, appliance_repo, user["_id"], _parse_id(warranty_id), payload
    )
    return serialize_warranty(document)


@router.delete("/{warranty_id}", status_code=204)
def delete(
    warranty_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: WarrantyRepository = Depends(get_warranty_repository),
) -> Response:
    delete_warranty(repo, user["_id"], _parse_id(warranty_id))
    return Response(status_code=204)
