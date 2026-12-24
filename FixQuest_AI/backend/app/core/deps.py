"""Reusable authentication/authorization dependencies."""

from __future__ import annotations

from typing import Any

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from app.ai.provider import DiagnosisProvider
from app.core.config import get_settings
from app.core.errors import ApiError, ErrorCode
from app.core.firebase import (
    FirebaseAuthService,
    FirebaseConfigError,
    FirebaseServiceError,
    FirebaseTokenError,
    get_firebase_auth_service,
)
from app.core.firestore import get_firestore_service
from app.core.ids import is_valid_object_id, parse_object_id
from app.core.security import TokenError, decode_access_token
from app.db.client import get_database
from app.db.firestore_backend import DocumentBackend
from app.repositories.appliances import ApplianceRepository
from app.repositories.audit import AuditRepository
from app.repositories.auth_identities import AuthIdentityRepository
from app.repositories.conversations import ConversationRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.repositories.feedback import FeedbackRepository
from app.repositories.firestore_repositories import (
    FirestoreApplianceRepository,
    FirestoreAuditRepository,
    FirestoreAuthIdentityRepository,
    FirestoreConversationRepository,
    FirestoreDiagnosisRepository,
    FirestoreFeedbackRepository,
    FirestoreMaintenanceRepository,
    FirestoreNotificationRepository,
    FirestoreStatsRepository,
    FirestoreTechnicianRepository,
    FirestoreUserRepository,
    FirestoreWarrantyRepository,
)
from app.repositories.maintenance import MaintenanceRepository
from app.repositories.notifications import NotificationRepository
from app.repositories.stats import StatsRepository
from app.repositories.technicians import TechnicianRepository
from app.repositories.users import UserRepository
from app.repositories.warranties import WarrantyRepository

bearer_scheme = HTTPBearer(auto_error=False)

_UNAUTHORIZED = (ErrorCode.UNAUTHORIZED, "Authentication required.", 401)
_INVALID_TOKEN = (ErrorCode.UNAUTHORIZED, "Invalid or expired token.", 401)


def get_db() -> Database | None:
    """Provide the Mongo handle for the legacy backend (None in Firestore mode)."""
    if get_settings().firestore_enabled:
        return None
    return get_database()


def get_data_backend() -> DocumentBackend | None:
    """Return the Firestore backend when ``DATA_BACKEND=firestore``, else None."""
    if get_settings().firestore_enabled:
        return get_firestore_service().backend
    return None


def get_user_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreUserRepository(backend)
    return UserRepository(db)


def get_auth_identity_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreAuthIdentityRepository(backend)
    return AuthIdentityRepository(db)


def get_appliance_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreApplianceRepository(backend)
    return ApplianceRepository(db)


def get_diagnosis_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreDiagnosisRepository(backend)
    return DiagnosisRepository(db)


def get_feedback_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreFeedbackRepository(backend)
    return FeedbackRepository(db)


def get_maintenance_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreMaintenanceRepository(backend)
    return MaintenanceRepository(db)


def get_warranty_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreWarrantyRepository(backend)
    return WarrantyRepository(db)


def get_notification_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreNotificationRepository(backend)
    return NotificationRepository(db)


def get_technician_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreTechnicianRepository(backend)
    return TechnicianRepository(db)


def get_audit_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreAuditRepository(backend)
    return AuditRepository(db)


def get_stats_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    if backend is not None:
        return FirestoreStatsRepository(backend)
    return StatsRepository(db)


def get_conversation_repository(
    db: Database | None = Depends(get_db),
    backend: DocumentBackend | None = Depends(get_data_backend),
):
    limit = get_settings().firestore_conversation_limit
    if backend is not None:
        return FirestoreConversationRepository(backend, limit=limit)
    return ConversationRepository(db, limit=limit)


def get_diagnosis_provider() -> DiagnosisProvider | None:
    """Provider override hook; None lets the service build from server settings."""
    return None


def _legacy_user(
    token: str,
    repo: UserRepository,
) -> dict[str, Any]:
    try:
        payload = decode_access_token(token)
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


def _firebase_user(
    token: str,
    repo: UserRepository,
    identity_repo: AuthIdentityRepository,
    firebase: FirebaseAuthService,
) -> dict[str, Any]:
    try:
        claims = firebase.verify_id_token(token)
    except FirebaseTokenError:
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status) from None
    except (FirebaseConfigError, FirebaseServiceError):
        raise ApiError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "Authentication service is temporarily unavailable.",
            status_code=503,
        ) from None

    uid = str(claims.get("uid") or claims.get("sub") or "")
    if not uid:
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status)

    identity = identity_repo.get_by_uid(uid)
    if identity is None:
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status)

    user = repo.get_by_id(identity["user_id"])
    if user is None or not user.get("is_active", False):
        code, message, status = _INVALID_TOKEN
        raise ApiError(code, message, status_code=status)
    return user


def _is_legacy_access_token(token: str) -> bool:
    """Only routes the token to the correct verifier; never trusts these claims."""
    try:
        claims = jwt.decode(
            token,
            options={"verify_signature": False, "verify_exp": False, "verify_aud": False},
        )
    except jwt.InvalidTokenError:
        return False
    return claims.get("type") == "access"


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    repo: UserRepository = Depends(get_user_repository),
    identity_repo: AuthIdentityRepository = Depends(get_auth_identity_repository),
    firebase: FirebaseAuthService = Depends(get_firebase_auth_service),
) -> dict[str, Any]:
    """Resolve the authenticated user from a Firebase ID token or legacy JWT."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        code, message, status = _UNAUTHORIZED
        raise ApiError(code, message, status_code=status)

    token = credentials.credentials
    mode = get_settings().auth_mode.strip().lower()

    if mode == "legacy":
        return _legacy_user(token, repo)

    if mode == "firebase":
        return _firebase_user(token, repo, identity_repo, firebase)

    # Dual mode: route only, then verify with the corresponding verifier.
    if _is_legacy_access_token(token):
        return _legacy_user(token, repo)
    return _firebase_user(token, repo, identity_repo, firebase)


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Allow only active, non-demo users whose DB role is `admin`."""
    if user.get("role") != "admin" or bool(user.get("is_demo", False)):
        raise ApiError(
            ErrorCode.FORBIDDEN,
            "You do not have permission to perform this action.",
            status_code=403,
        )
    return user
