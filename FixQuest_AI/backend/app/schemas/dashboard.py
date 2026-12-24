"""Authenticated, owner-scoped dashboard summary schema."""

from pydantic import BaseModel, Field

from app.schemas.appliances import ApplianceResponse
from app.schemas.diagnoses import DiagnosisResponse
from app.schemas.maintenance import MaintenanceResponse
from app.schemas.warranties import WarrantyResponse


class DashboardSummaryResponse(BaseModel):
    active_appliances: int
    archived_appliances: int
    pending_maintenance: int
    maintenance_due_soon: int
    maintenance_overdue: int
    warranties_total: int
    warranties_expiring_soon: int
    warranties_expired: int
    diagnoses_total: int
    unread_notifications: int
    recent_appliances: list[ApplianceResponse] = Field(default_factory=list)
    recent_maintenance: list[MaintenanceResponse] = Field(default_factory=list)
    recent_diagnoses: list[DiagnosisResponse] = Field(default_factory=list)
    expiring_warranties: list[WarrantyResponse] = Field(default_factory=list)
