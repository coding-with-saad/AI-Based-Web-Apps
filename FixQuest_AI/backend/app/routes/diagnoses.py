"""Owner-scoped diagnosis history and feedback routes."""

from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query

from app.ai.provider import DiagnosisProvider
from app.ai.schema import Urgency
from app.core.deps import (
    get_appliance_repository,
    get_current_user,
    get_diagnosis_provider,
    get_diagnosis_repository,
    get_feedback_repository,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.repositories.feedback import FeedbackRepository
from app.schemas.common import Page, PaginationParams, build_page
from app.schemas.diagnoses import (
    DiagnosisFeedbackRequest,
    DiagnosisFeedbackResponse,
    DiagnosisRequest,
    DiagnosisResponse,
)
from app.services.diagnosis_history_service import (
    add_feedback,
    create_diagnosis_record,
    get_diagnosis,
    list_diagnoses,
    serialize_diagnosis,
    serialize_feedback,
)

router = APIRouter(prefix="/diagnoses", tags=["diagnoses"])


def _parse_path_id(value: str, message: str = "Diagnosis not found.") -> ObjectId:
    if not is_valid_object_id(value):
        raise ApiError(ErrorCode.NOT_FOUND, message, status_code=404)
    return parse_object_id(value)


def _parse_query_appliance_id(value: str | None) -> ObjectId | None:
    if value is None:
        return None
    if not is_valid_object_id(value):
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            "Invalid appliance_id.",
            status_code=422,
            details=[{"field": "appliance_id", "message": "Invalid ObjectId."}],
        )
    return parse_object_id(value)


class DiagnosisListParams:
    def __init__(
        self,
        pagination: PaginationParams = Depends(),
        appliance_id: str | None = Query(default=None),
        urgency: Urgency | None = Query(default=None),
        search: str | None = Query(default=None, max_length=120),
    ) -> None:
        self.pagination = pagination
        self.appliance_id = appliance_id
        self.urgency = urgency
        self.search = search


@router.post("", response_model=DiagnosisResponse, status_code=201)
async def create(
    payload: DiagnosisRequest,
    user: dict[str, Any] = Depends(get_current_user),
    diagnosis_repo: DiagnosisRepository = Depends(get_diagnosis_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
    provider: DiagnosisProvider | None = Depends(get_diagnosis_provider),
) -> DiagnosisResponse:
    document = await create_diagnosis_record(
        diagnosis_repo=diagnosis_repo,
        appliance_repo=appliance_repo,
        owner_id=user["_id"],
        payload=payload,
        provider=provider,
    )
    return serialize_diagnosis(document)


@router.get("", response_model=Page[DiagnosisResponse])
def list_items(
    params: DiagnosisListParams = Depends(),
    user: dict[str, Any] = Depends(get_current_user),
    repo: DiagnosisRepository = Depends(get_diagnosis_repository),
) -> Page[DiagnosisResponse]:
    documents, total = list_diagnoses(
        repo,
        user["_id"],
        appliance_id=_parse_query_appliance_id(params.appliance_id),
        urgency=params.urgency,
        skip=params.pagination.skip,
        limit=params.pagination.limit,
        search=params.search,
    )
    items = [serialize_diagnosis(document) for document in documents]
    return build_page(items, total, params.pagination)


@router.get("/{diagnosis_id}", response_model=DiagnosisResponse)
def read(
    diagnosis_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo: DiagnosisRepository = Depends(get_diagnosis_repository),
) -> DiagnosisResponse:
    document = get_diagnosis(repo, user["_id"], _parse_path_id(diagnosis_id))
    return serialize_diagnosis(document)


@router.post(
    "/{diagnosis_id}/feedback",
    response_model=DiagnosisFeedbackResponse,
    status_code=201,
)
def submit_feedback(
    diagnosis_id: str,
    payload: DiagnosisFeedbackRequest,
    user: dict[str, Any] = Depends(get_current_user),
    diagnosis_repo: DiagnosisRepository = Depends(get_diagnosis_repository),
    feedback_repo: FeedbackRepository = Depends(get_feedback_repository),
) -> DiagnosisFeedbackResponse:
    document = add_feedback(
        feedback_repo=feedback_repo,
        diagnosis_repo=diagnosis_repo,
        owner_id=user["_id"],
        diagnosis_id=_parse_path_id(diagnosis_id),
        payload=payload,
    )
    return serialize_feedback(document)
