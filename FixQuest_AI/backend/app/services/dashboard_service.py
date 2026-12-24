"""Dashboard summary aggregation shared by MongoDB and Firestore backends."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from bson import ObjectId

from app.repositories.appliances import ApplianceRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.notifications import NotificationRepository
from app.repositories.warranties import WarrantyRepository
from app.schemas.dashboard import DashboardSummaryResponse
from app.schemas.maintenance import MaintenanceStatus, today_utc
from app.schemas.warranties import WarrantyStatus
from app.services.appliance_service import serialize_appliance
from app.services.diagnosis_history_service import serialize_diagnosis
from app.services.maintenance_service import serialize_task
from app.services.warranty_service import serialize_warranty

DASHBOARD_RECENT_LIMIT = 4
DASHBOARD_MAINTENANCE_LIMIT = 5
DASHBOARD_WARRANTY_LIMIT = 3
DUE_SOON_DAYS = 7


def _midnight(value: date) -> datetime:
    return datetime.combine(value, time.min, tzinfo=timezone.utc)


def build_summary(
    *,
    appliance_repo: Any,
    maintenance_repo: Any,
    warranty_repo: Any,
    diagnosis_repo: Any,
    notification_repo: Any,
    owner_id: ObjectId,
    today: date | None = None,
) -> DashboardSummaryResponse:
    today_value = today or today_utc()
    due_soon_limit = _midnight(today_value + timedelta(days=DUE_SOON_DAYS))
    yesterday_limit = _midnight(today_value - timedelta(days=1))

    active_appliances, active_count = appliance_repo.list_by_owner(
        owner_id,
        category=None,
        status="active",
        search=None,
        skip=0,
        limit=DASHBOARD_RECENT_LIMIT,
    )
    _, archived_count = appliance_repo.list_by_owner(
        owner_id,
        category=None,
        status="retired",
        search=None,
        skip=0,
        limit=1,
    )

    pending_tasks, pending_count = maintenance_repo.list_by_owner(
        owner_id,
        status=MaintenanceStatus.PENDING.value,
        appliance_id=None,
        due_before=None,
        skip=0,
        limit=DASHBOARD_MAINTENANCE_LIMIT,
    )
    _, due_soon_total = maintenance_repo.list_by_owner(
        owner_id,
        status=MaintenanceStatus.PENDING.value,
        appliance_id=None,
        due_before=due_soon_limit,
        skip=0,
        limit=1,
    )
    _, overdue_count = maintenance_repo.list_by_owner(
        owner_id,
        status=MaintenanceStatus.PENDING.value,
        appliance_id=None,
        due_before=yesterday_limit,
        skip=0,
        limit=1,
    )
    due_soon_count = max(0, due_soon_total - overdue_count)

    _, warranty_total = warranty_repo.list_by_owner(
        owner_id,
        appliance_id=None,
        expiring_before=None,
        skip=0,
        limit=1,
    )
    expiring_docs, expiring_count = warranty_repo.list_by_owner(
        owner_id,
        appliance_id=None,
        expiring_before=None,
        status=WarrantyStatus.EXPIRING_SOON.value,
        today=today_value,
        skip=0,
        limit=DASHBOARD_WARRANTY_LIMIT,
    )
    _, expired_count = warranty_repo.list_by_owner(
        owner_id,
        appliance_id=None,
        expiring_before=None,
        status=WarrantyStatus.EXPIRED.value,
        today=today_value,
        skip=0,
        limit=1,
    )

    recent_diagnoses, diagnosis_total = diagnosis_repo.list_by_owner(
        owner_id,
        appliance_id=None,
        urgency=None,
        skip=0,
        limit=DASHBOARD_RECENT_LIMIT,
    )

    return DashboardSummaryResponse(
        active_appliances=active_count,
        archived_appliances=archived_count,
        pending_maintenance=pending_count,
        maintenance_due_soon=due_soon_count,
        maintenance_overdue=overdue_count,
        warranties_total=warranty_total,
        warranties_expiring_soon=expiring_count,
        warranties_expired=expired_count,
        diagnoses_total=diagnosis_total,
        unread_notifications=notification_repo.count_unread(owner_id),
        recent_appliances=[
            serialize_appliance(document) for document in active_appliances
        ],
        recent_maintenance=[serialize_task(document) for document in pending_tasks],
        recent_diagnoses=[
            serialize_diagnosis(document) for document in recent_diagnoses
        ],
        expiring_warranties=[
            serialize_warranty(document) for document in expiring_docs
        ],
    )
