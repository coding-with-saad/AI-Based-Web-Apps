"""Admin-only routes with DB-role checks on every endpoint."""

from typing import Any, Literal

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.core.deps import (
    get_audit_repository,
    get_feedback_repository,
    get_stats_repository,
    get_user_repository,
    require_admin,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.audit import AuditRepository
from app.repositories.feedback import FeedbackRepository
from app.repositories.users import UserRepository
from app.schemas.admin import (
    AdminFeedbackResponse,
    AdminStatsResponse,
    AdminUserResponse,
    AdminUserUpdate,
    AuditLogResponse,
    FeedbackReviewRequest,
)
from app.schemas.common import Page, PaginationParams, build_page
from app.services import admin_service

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)


class AdminUserListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        search: str | None = Query(default=None, max_length=120),
        role: Literal["user", "admin"] | None = Query(default=None),
        is_active: bool | None = Query(default=None),
    ) -> None:
        self.pagination = pagination
        self.search = search
        self.role = role
        self.is_active = is_active


class AdminFeedbackListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        review_status: Literal["pending", "approved", "rejected"] | None = Query(
            default=None
        ),
        diagnosis_id: str | None = Query(default=None),
        search: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.review_status = review_status
        self.diagnosis_id = diagnosis_id
        self.search = search


class AuditListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        action: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.action = action


def _parse_id(value: str, message: str) -> ObjectId:
    if not is_valid_object_id(value):
        raise ApiError(ErrorCode.NOT_FOUND, message, status_code=404)
    return parse_object_id(value)


def _serialize_audit(document: dict[str, Any]) -> AuditLogResponse:
    return AuditLogResponse(
        id=str(document["_id"]),
        actor_id=str(document["actor_id"]) if document.get("actor_id") else None,
        actor_role=document.get("actor_role"),
        action=document["action"],
        target_collection=document.get("target_collection"),
        target_id=str(document["target_id"]) if document.get("target_id") else None,
        metadata=document.get("metadata") or {},
        created_at=document["created_at"],
    )


@router.get("/users", response_model=Page[AdminUserResponse])
def list_users(
    params: AdminUserListParams = Depends(),
    repo: UserRepository = Depends(get_user_repository),
) -> Page[AdminUserResponse]:
    documents, total = admin_service.list_users(
        repo,
        search=params.search,
        role=params.role,
        is_active=params.is_active,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
    )
    items = [admin_service.serialize_admin_user(document) for document in documents]
    return build_page(items, total, params.pagination)


@router.patch("/users/{user_id}", response_model=AdminUserResponse)
def update_user(
    user_id: str,
    payload: AdminUserUpdate,
    actor: dict[str, Any] = Depends(require_admin),
    repo: UserRepository = Depends(get_user_repository),
    audit_repo: AuditRepository = Depends(get_audit_repository),
) -> AdminUserResponse:
    updated = admin_service.update_user(
        repo,
        audit_repo,
        actor,
        _parse_id(user_id, "User not found."),
        payload,
    )
    return admin_service.serialize_admin_user(updated)


@router.get("/stats", response_model=AdminStatsResponse)
def stats(stats_repo=Depends(get_stats_repository)) -> AdminStatsResponse:
    return admin_service.collect_stats(stats_repo)


@router.get("/feedback", response_model=Page[AdminFeedbackResponse])
def list_feedback(
    params: AdminFeedbackListParams = Depends(),
    repo: FeedbackRepository = Depends(get_feedback_repository),
) -> Page[AdminFeedbackResponse]:
    diagnosis_id = (
        _parse_id(params.diagnosis_id, "Feedback not found.")
        if params.diagnosis_id
        else None
    )
    documents, total = admin_service.list_feedback(
        repo,
        review_status=params.review_status,
        diagnosis_id=diagnosis_id,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
        search=params.search,
    )
    items = [admin_service.serialize_admin_feedback(document) for document in documents]
    return build_page(items, total, params.pagination)


@router.post("/feedback/{feedback_id}/review", response_model=AdminFeedbackResponse)
def review_feedback(
    feedback_id: str,
    payload: FeedbackReviewRequest,
    actor: dict[str, Any] = Depends(require_admin),
    repo: FeedbackRepository = Depends(get_feedback_repository),
    audit_repo: AuditRepository = Depends(get_audit_repository),
) -> AdminFeedbackResponse:
    updated = admin_service.review_feedback(
        repo,
        audit_repo,
        actor,
        _parse_id(feedback_id, "Feedback not found."),
        payload,
    )
    return admin_service.serialize_admin_feedback(updated)


@router.get("/audit-logs", response_model=Page[AuditLogResponse])
def list_audit_logs(
    params: AuditListParams = Depends(),
    repo: AuditRepository = Depends(get_audit_repository),
) -> Page[AuditLogResponse]:
    documents, total = repo.list_logs(
        action=params.action,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
    )
    items = [_serialize_audit(document) for document in documents]
    return build_page(items, total, params.pagination)
