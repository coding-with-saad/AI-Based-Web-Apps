"""Owner-scoped in-app notification routes.

Every route requires authentication and acts only on the current user's
notifications. Reminder generation runs on demand inside authenticated
requests; there is no background worker or scheduler.
"""

from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.core.deps import (
    get_appliance_repository,
    get_current_user,
    get_maintenance_repository,
    get_notification_repository,
    get_warranty_repository,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.notifications import NotificationRepository
from app.repositories.warranties import WarrantyRepository
from app.schemas.common import Page, PaginationParams, build_page
from app.schemas.notifications import (
    GenerateRemindersResponse,
    MarkAllReadResponse,
    NotificationResponse,
    NotificationType,
    UnreadCountResponse,
)
from app.services.notification_service import (
    generate_reminders,
    list_notifications,
    mark_all_read,
    mark_read,
    serialize_notification,
    unread_count,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _parse_id(value: str) -> ObjectId:
    if not is_valid_object_id(value):
        raise ApiError(
            ErrorCode.NOT_FOUND, "Notification not found.", status_code=404
        )
    return parse_object_id(value)


def _generate(
    user: dict[str, Any],
    notification_repo: NotificationRepository,
    maintenance_repo: MaintenanceRepository,
    warranty_repo: WarrantyRepository,
    appliance_repo: ApplianceRepository,
) -> int:
    return generate_reminders(
        notification_repo,
        maintenance_repo,
        warranty_repo,
        appliance_repo,
        user["_id"],
    )


@router.post("/generate", response_model=GenerateRemindersResponse)
def generate(
    user: dict[str, Any] = Depends(get_current_user),
    notification_repo: NotificationRepository = Depends(get_notification_repository),
    maintenance_repo: MaintenanceRepository = Depends(get_maintenance_repository),
    warranty_repo: WarrantyRepository = Depends(get_warranty_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> GenerateRemindersResponse:
    created = _generate(
        user, notification_repo, maintenance_repo, warranty_repo, appliance_repo
    )
    return GenerateRemindersResponse(
        created=created,
        unread_count=unread_count(notification_repo, user["_id"]),
    )


@router.post("/read-all", response_model=MarkAllReadResponse)
def read_all(
    user: dict[str, Any] = Depends(get_current_user),
    repo: NotificationRepository = Depends(get_notification_repository),
) -> MarkAllReadResponse:
    updated = mark_all_read(repo, user["_id"])
    return MarkAllReadResponse(updated=updated, unread_count=0)


@router.get("/unread-count", response_model=UnreadCountResponse)
def get_unread_count(
    user: dict[str, Any] = Depends(get_current_user),
    notification_repo: NotificationRepository = Depends(get_notification_repository),
) -> UnreadCountResponse:
    # Read-only: navigation and badge refreshes must never trigger generation.
    return UnreadCountResponse(
        unread_count=unread_count(notification_repo, user["_id"])
    )


@router.get("", response_model=Page[NotificationResponse])
def list_items(
    params: PaginationParams = Depends(),
    search: str | None = Query(default=None, max_length=120),
    unread: bool | None = Query(default=None),
    notification_type: NotificationType | None = Query(default=None, alias="type"),
    user: dict[str, Any] = Depends(get_current_user),
    notification_repo: NotificationRepository = Depends(get_notification_repository),
    maintenance_repo: MaintenanceRepository = Depends(get_maintenance_repository),
    warranty_repo: WarrantyRepository = Depends(get_warranty_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> Page[NotificationResponse]:
    # Listing remains an authenticated, throttled (once per owner per day)
    # generation trigger so reminders appear without a background scheduler.
    _generate(
        user, notification_repo, maintenance_repo, warranty_repo, appliance_repo
    )
    documents, total = list_notifications(
        notification_repo,
        user["_id"],
        skip=params.skip,
        limit=params.limit,
        search=search,
        unread=unread,
        notification_type=notification_type.value if notification_type else None,
    )
    items = [serialize_notification(document) for document in documents]
    return build_page(items, total, params)


@router.post("/{notification_id}/read", response_model=NotificationResponse)
def mark_one_read(
    notification_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: NotificationRepository = Depends(get_notification_repository),
) -> NotificationResponse:
    document = mark_read(repo, user["_id"], _parse_id(notification_id))
    return serialize_notification(document)
