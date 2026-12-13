"""Reusable authentication/authorization dependencies."""

from __future__ import annotations

from typing import Any

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from app.ai.provider import DiagnosisProvider
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.core.security import TokenError, decode_access_token
from app.db.client import get_database
from app.repositories.appliances import ApplianceRepository
from app.repositories.audit import AuditRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.repositories.feedback import FeedbackRepository
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.technicians import TechnicianRepository
from app.repositories.users import UserRepository
from app.repositories.warranties import WarrantyRepository

bearer_scheme = HTTPBearer(auto_error=False)

_UNAUTHORIZED = (ErrorCode.UNAUTHORIZED, "Authentication required.", 401)
_INVALID_TOKEN = (ErrorCode.UNAUTHORIZED, "Invalid or expired token.", 401)


def get_db() -> Database:
    """Provide the configured database handle (overridable in tests)."""
    return get_database()


def get_user_repository(db: Database = Depends(get_db)) -> UserRepository:
    return UserRepository(db)


def get_appliance_repository(db: Database = Depends(get_db)) -> ApplianceRepository:
    return ApplianceRepository(db)


def get_diagnosis_repository(db: Database = Depends(get_db)) -> DiagnosisRepository:
    return DiagnosisRepository(db)


def get_feedback_repository(db: Database = Depends(get_db)) -> FeedbackRepository:
    return FeedbackRepository(db)


def get_maintenance_repository(db: Database = Depends(get_db)) -> MaintenanceRepository:
    return MaintenanceRepository(db)


def get_warranty_repository(db: Database = Depends(get_db)) -> WarrantyRepository:
    return WarrantyRepository(db)


def get_technician_repository(db: Database = Depends(get_db)) -> TechnicianRepository:
    return TechnicianRepository(db)


def get_audit_repository(db: Database = Depends(get_db)) -> AuditRepository:
    return AuditRepository(db)


def get_diagnosis_provider() -> DiagnosisProvider | None:
    """Provider override hook; None lets the service build from server settings."""
    return None


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    repo: UserRepository = Depends(get_user_repository),
) -> dict[str, Any]:
    """Resolve the authenticated user from a Bearer access token."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        code, message, status = _UNAUTHORIZED
        raise ApiError(code, message, status_code=status)

    try:
        payload = decode_access_token(credentials.credentials)
    except TokenError:
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status) from None

    subject = payload.get("sub")
    if not is_valid_object_id(subject):
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status)

    user = repo.get_by_id(parse_object_id(subject))
    if user is None or not user.get("is_active", False):
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status)
    return user


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Allow only users whose DB role is `admin` (role re-checked from DB)."""
    if user.get("role") != "admin":
        raise ApiError(
            ErrorCode.FORBIDDEN,
            "You do not have permission to perform this action.",
            status_code=403,
        )
    return user
