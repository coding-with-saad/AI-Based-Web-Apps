"""Authentication business logic (legacy and Firebase-backed)."""

from __future__ import annotations

import logging
from typing import Any

from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError, ErrorCode
from app.core.firebase import (
    FirebaseAuthService,
    FirebaseServiceError,
    FirebaseUserConflictError,
)
from app.core.security import hash_password, normalize_email, verify_password
from app.repositories.auth_identities import AuthIdentityRepository
from app.repositories.users import UserRepository
from app.schemas.auth import UserResponse

logger = logging.getLogger(__name__)


def serialize_user(user: dict[str, Any]) -> UserResponse:
    """Convert a user document to the public response model (no hash)."""
    return UserResponse(
        id=str(user["_id"]),
        email=user["email"],
        full_name=user["full_name"],
        role=user.get("role", "user"),
        is_active=bool(user.get("is_active", True)),
        is_demo=bool(user.get("is_demo", False)),
        created_at=user["created_at"],
        updated_at=user["updated_at"],
    )


def register_user(
    repo: UserRepository,
    *,
    email: str,
    password: str,
    full_name: str,
) -> dict[str, Any]:
    """Register a new user. Role is always server-assigned to `user`."""
    normalized = normalize_email(email)

    # Fast pre-check for a friendly error; the unique index + DuplicateKeyError
    # handling below closes the race window safely.
    if repo.get_by_email(normalized) is not None:
        raise ApiError(
            ErrorCode.CONFLICT,
            "An account with this email already exists.",
            status_code=409,
        )

    try:
        return repo.create_user(
            email=normalized,
            password_hash=hash_password(password),
            full_name=full_name.strip(),
            role="user",
        )
    except DuplicateKeyError as exc:
        raise ApiError(
            ErrorCode.CONFLICT,
            "An account with this email already exists.",
            status_code=409,
        ) from exc


def authenticate(repo: UserRepository, *, email: str, password: str) -> dict[str, Any]:
    """Validate credentials. Uses one generic error to avoid user enumeration."""
    user = repo.get_by_email(normalize_email(email))
    if user is None or not verify_password(user.get("password_hash", ""), password):
        raise ApiError(ErrorCode.UNAUTHORIZED, "Invalid email or password.", status_code=401)
    if not user.get("is_active", False):
        raise ApiError(ErrorCode.UNAUTHORIZED, "Invalid email or password.", status_code=401)
    return user


def update_profile(
    repo: UserRepository,
    user: dict[str, Any],
    *,
    full_name: str | None,
    current_password: str | None,
    new_password: str | None,
) -> dict[str, Any]:
    """Update only allowed profile fields for the authenticated user."""
    updates: dict[str, Any] = {}

    if full_name is not None:
        updates["full_name"] = full_name.strip()

    if new_password is not None:
        if not current_password or not verify_password(
            user.get("password_hash", ""), current_password
        ):
            raise ApiError(
                ErrorCode.VALIDATION_ERROR,
                "Current password is incorrect.",
                status_code=400,
                details=[{"field": "current_password", "message": "Current password is incorrect."}],
            )
        updates["password_hash"] = hash_password(new_password)

    updated = repo.update_user(user["_id"], updates)
    if updated is None:
        raise ApiError(ErrorCode.NOT_FOUND, "User not found.", status_code=404)
    return updated


def _conflict_email() -> ApiError:
    return ApiError(
        ErrorCode.CONFLICT,
        "An account with this email already exists.",
        status_code=409,
    )


def _firebase_unavailable() -> ApiError:
    return ApiError(
        ErrorCode.SERVICE_UNAVAILABLE,
        "Authentication service is temporarily unavailable.",
        status_code=503,
    )


def register_firebase_user(
    repo: UserRepository,
    identity_repo: AuthIdentityRepository,
    firebase: FirebaseAuthService,
    *,
    email: str,
    password: str,
    full_name: str,
    store_legacy_hash: bool,
    is_demo: bool = False,
) -> dict[str, Any]:
    """Create a Firebase Auth user plus the MongoDB profile and UID mapping.

    Compensating steps keep the two systems consistent: if the profile or the
    identity mapping cannot be written, the Firebase user created by this call
    is deleted again.
    """
    normalized = normalize_email(email)

    if repo.get_by_email(normalized) is not None:
        raise _conflict_email()

    try:
        record = firebase.create_user(
            email=normalized,
            password=password,
            display_name=full_name.strip(),
        )
    except FirebaseUserConflictError:
        raise _conflict_email() from None
    except FirebaseServiceError:
        raise _firebase_unavailable() from None

    try:
        user = repo.create_user(
            email=normalized,
            password_hash=hash_password(password) if store_legacy_hash else None,
            full_name=full_name.strip(),
            role="user",
            is_demo=is_demo,
        )
    except DuplicateKeyError:
        _safe_delete_firebase_user(firebase, record.uid)
        raise _conflict_email() from None
    except Exception:
        _safe_delete_firebase_user(firebase, record.uid)
        raise

    try:
        identity_repo.create(
            firebase_uid=record.uid,
            user_id=user["_id"],
            email=normalized,
        )
    except Exception:
        _safe_delete_firebase_user(firebase, record.uid)
        repo.delete_user(user["_id"])
        raise

    return user


def _safe_delete_firebase_user(firebase: FirebaseAuthService, uid: str) -> None:
    """Best-effort rollback; never masks the original failure."""
    try:
        firebase.delete_user(uid)
    except Exception:  # noqa: BLE001 - rollback must not raise
        logger.warning("Firebase rollback could not delete an orphaned Auth user")


def ensure_firebase_identity(
    identity_repo: AuthIdentityRepository,
    firebase: FirebaseAuthService,
    user: dict[str, Any],
    *,
    password: str,
) -> str | None:
    """Link an authenticated legacy user to Firebase and return its UID.

    Returns ``None`` when Firebase is not reachable; the caller can still issue
    a legacy access token, so a Firebase outage does not lock existing users
    out during the dual-auth transition.
    """
    uid = str(user["_id"])
    identity = identity_repo.get_by_uid(uid)
    if identity is not None:
        identity_repo.touch(uid)
        return uid

    try:
        existing = firebase.get_user_by_email(user["email"])
        if existing is not None:
            record = existing
        else:
            record = firebase.create_user(
                email=user["email"],
                password=password,
                display_name=user.get("full_name"),
            )
    except FirebaseUserConflictError:
        # Another request linked this email concurrently; resolve by lookup.
        try:
            record = firebase.get_user_by_email(user["email"])
        except FirebaseServiceError:
            return None
        if record is None:
            return None
    except FirebaseServiceError:
        return None

    try:
        identity_repo.create(
            firebase_uid=record.uid,
            user_id=user["_id"],
            email=user["email"],
        )
    except DuplicateKeyError:
        # The mapping already exists under the same UID; treat as success.
        if identity_repo.get_by_uid(record.uid) is None:
            return None
    except Exception:  # noqa: BLE001 - mapping failure must not break login
        logger.warning("Legacy user could not be linked to Firebase")
        return None

    return record.uid


def create_firebase_custom_token(
    firebase: FirebaseAuthService, uid: str
) -> str | None:
    """Return a custom token, or ``None`` when Firebase is unavailable."""
    try:
        return firebase.create_custom_token(uid)
    except FirebaseServiceError:
        return None
