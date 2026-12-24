"""Admin business logic: minimal user management, feedback review, stats, audit."""

from __future__ import annotations

from typing import Any

from bson import ObjectId

from app.core.errors import ApiError, ErrorCode
from app.db.collections import FEEDBACK, USERS
from app.repositories.audit import AuditRepository
from app.repositories.feedback import FeedbackRepository
from app.repositories.users import UserRepository
from app.schemas.admin import (
    AdminFeedbackResponse,
    AdminStatsResponse,
    AdminUserResponse,
    AdminUserUpdate,
    FeedbackReviewRequest,
)


def _user_not_found() -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, "User not found.", status_code=404)


def _feedback_not_found() -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, "Feedback not found.", status_code=404)


def _conflict(message: str) -> ApiError:
    return ApiError(ErrorCode.CONFLICT, message, status_code=409)


def serialize_admin_user(user: dict[str, Any]) -> AdminUserResponse:
    """Minimal admin user view: never includes password hashes or tokens."""
    return AdminUserResponse(
        id=str(user["_id"]),
        email=user["email"],
        full_name=user["full_name"],
        role=user.get("role", "user"),
        is_active=bool(user.get("is_active", True)),
        created_at=user["created_at"],
        updated_at=user["updated_at"],
    )


def list_users(
    repo: UserRepository,
    *,
    search: str | None,
    role: str | None,
    is_active: bool | None,
    skip: int,
    limit: int,
) -> tuple[list[dict[str, Any]], int]:
    return repo.list_users(
        search=search,
        role=role,
        is_active=is_active,
        skip=skip,
        limit=limit,
    )


def update_user(
    repo: UserRepository,
    audit_repo: AuditRepository,
    actor: dict[str, Any],
    user_id: ObjectId,
    payload: AdminUserUpdate,
) -> dict[str, Any]:
    """Update role/activation with self-lockout and last-admin protection."""
    target = repo.get_by_id(user_id)
    if target is None:
        raise _user_not_found()

    updates = payload.model_dump(exclude_unset=True)

    if target.get("is_demo") and updates.get("role") == "admin":
        raise _conflict("Demo accounts cannot be promoted to administrators.")

    demoting = updates.get("role") == "user" and target.get("role") == "admin"
    deactivating = updates.get("is_active") is False and bool(
        target.get("is_active", True)
    )
    if target["_id"] == actor["_id"] and (demoting or deactivating):
        raise _conflict("You cannot demote or deactivate your own admin account.")

    if demoting or deactivating:
        remaining_admins = repo.count(
            {
                "role": "admin",
                "is_active": True,
                "_id": {"$ne": target["_id"]},
            }
        )
        if remaining_admins == 0:
            raise _conflict("At least one active admin account must remain.")

    updated = repo.update_user(user_id, updates)
    if updated is None:
        raise _user_not_found()

    audit_repo.record(
        actor=actor,
        action="admin.user.update",
        target_collection=USERS,
        target_id=user_id,
        metadata={"fields": sorted(updates.keys())},
    )
    return updated


def collect_stats(stats_repo: Any) -> AdminStatsResponse:
    """Bounded, read-only dashboard counts (no unbounded scans returned)."""
    return AdminStatsResponse(**stats_repo.snapshot())


def serialize_admin_feedback(document: dict[str, Any]) -> AdminFeedbackResponse:
    return AdminFeedbackResponse(
        id=str(document["_id"]),
        diagnosis_id=str(document["diagnosis_id"]),
        owner_id=str(document["owner_id"]),
        helpful=bool(document["helpful"]),
        corrected_category=document.get("corrected_category"),
        note=document.get("note"),
        review_status=document.get("review_status", "pending"),
        reviewed_by=(
            str(document["reviewed_by"]) if document.get("reviewed_by") else None
        ),
        reviewed_at=document.get("reviewed_at"),
        review_note=document.get("review_note"),
        created_at=document["created_at"],
    )


def list_feedback(
    repo: FeedbackRepository,
    *,
    review_status: str | None,
    diagnosis_id: ObjectId | None,
    skip: int,
    limit: int,
    search: str | None = None,
) -> tuple[list[dict[str, Any]], int]:
    return repo.list_for_admin(
        review_status=review_status,
        diagnosis_id=diagnosis_id,
        skip=skip,
        limit=limit,
        search=search,
    )


def review_feedback(
    repo: FeedbackRepository,
    audit_repo: AuditRepository,
    actor: dict[str, Any],
    feedback_id: ObjectId,
    payload: FeedbackReviewRequest,
) -> dict[str, Any]:
    existing = repo.get_by_id(feedback_id)
    if existing is None:
        raise _feedback_not_found()

    updated = repo.review(
        feedback_id,
        decision=payload.decision,
        reviewer_id=actor["_id"],
        note=payload.note,
    )
    if updated is None:
        raise _feedback_not_found()

    audit_repo.record(
        actor=actor,
        action="admin.feedback.review",
        target_collection=FEEDBACK,
        target_id=feedback_id,
        metadata={"decision": payload.decision},
    )
    return updated
