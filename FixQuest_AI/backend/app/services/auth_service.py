"""Authentication business logic."""

from __future__ import annotations

from typing import Any

from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError, ErrorCode
from app.core.security import hash_password, normalize_email, verify_password
from app.repositories.users import UserRepository
from app.schemas.auth import UserResponse


def serialize_user(user: dict[str, Any]) -> UserResponse:
    """Convert a user document to the public response model (no hash)."""
    return UserResponse(
        id=str(user["_id"]),
        email=user["email"],
        full_name=user["full_name"],
        role=user.get("role", "user"),
        is_active=bool(user.get("is_active", True)),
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
