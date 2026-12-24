"""Single authenticated dashboard summary endpoint."""

from typing import Any

from fastapi import APIRouter, Depends

from app.core.deps import (
    get_appliance_repository,
    get_current_user,
    get_diagnosis_repository,
    get_maintenance_repository,
    get_notification_repository,
    get_warranty_repository,
)
from app.schemas.dashboard import DashboardSummaryResponse
from app.services.dashboard_service import build_summary

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def summary(
    user: dict[str, Any] = Depends(get_current_user),
    appliance_repo=Depends(get_appliance_repository),
    maintenance_repo=Depends(get_maintenance_repository),
    warranty_repo=Depends(get_warranty_repository),
    diagnosis_repo=Depends(get_diagnosis_repository),
    notification_repo=Depends(get_notification_repository),
) -> DashboardSummaryResponse:
    return build_summary(
        appliance_repo=appliance_repo,
        maintenance_repo=maintenance_repo,
        warranty_repo=warranty_repo,
        diagnosis_repo=diagnosis_repo,
        notification_repo=notification_repo,
        owner_id=user["_id"],
    )
