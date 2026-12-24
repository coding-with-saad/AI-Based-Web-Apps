"""Diagnosis persistence, history, and feedback business logic."""

from __future__ import annotations

from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from app.ai.prompt import PROMPT_VERSION
from app.ai.schema import AIAdvice, SCHEMA_VERSION
from app.core.errors import ApiError, ErrorCode
from app.core.ids import parse_object_id
from app.core.time import utcnow
from app.repositories.appliances import ApplianceRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.repositories.feedback import FeedbackRepository
from app.schemas.diagnoses import (
    ApplianceSnapshot,
    DiagnosisFeedbackRequest,
    DiagnosisFeedbackResponse,
    DiagnosisRequest,
    DiagnosisResponse,
    INPUT_SUMMARY_LENGTH,
)
from app.services.diagnosis_service import generate_diagnosis


def _not_found(message: str = "Diagnosis not found.") -> ApiError:
    return ApiError(ErrorCode.NOT_FOUND, message, status_code=404)


def serialize_diagnosis(document: dict[str, Any]) -> DiagnosisResponse:
    snapshot = document.get("appliance_snapshot")
    appliance_id = document.get("appliance_id")
    return DiagnosisResponse(
        id=str(document["_id"]),
        appliance_id=str(appliance_id) if appliance_id is not None else None,
        appliance_snapshot=ApplianceSnapshot(**snapshot) if snapshot else None,
        symptoms=document["symptoms"],
        input_summary=document.get("input_summary", document["symptoms"][:INPUT_SUMMARY_LENGTH]),
        ai_response=AIAdvice.model_validate(document["ai_response"]),
        urgency=document["urgency"],
        safety_screened=bool(document.get("safety_screened", True)),
        safety_flags=list(document.get("safety_flags", [])),
        ai_generated=bool(document.get("ai_generated", True)),
        provider=document.get("provider", ""),
        model=document.get("model", ""),
        schema_version=document.get("schema_version", ""),
        prompt_version=document.get("prompt_version", ""),
        status=document.get("status", "completed"),
        created_at=document["created_at"],
    )


async def create_diagnosis_record(
    *,
    diagnosis_repo: DiagnosisRepository,
    appliance_repo: ApplianceRepository,
    owner_id: ObjectId,
    payload: DiagnosisRequest,
    provider: Any = None,
) -> dict[str, Any]:
    appliance_document: dict[str, Any] | None = None
    snapshot: dict[str, Any] | None = None
    category: str | None = None

    if payload.appliance_id is not None:
        if not ObjectId.is_valid(payload.appliance_id):
            raise _not_found("Appliance not found.")
        appliance_id = parse_object_id(payload.appliance_id)
        appliance_document = appliance_repo.get_by_id(owner_id, appliance_id)
        if appliance_document is None:
            raise _not_found("Appliance not found.")
        category = appliance_document["category"]
        snapshot = {
            "name": appliance_document["name"],
            "category": appliance_document["category"],
            "brand": appliance_document.get("brand"),
            "model": appliance_document.get("model"),
        }
    elif payload.category is not None:
        category = payload.category.value

    outcome = await generate_diagnosis(
        symptoms=payload.symptoms,
        category=category,
        appliance_context=snapshot,
        provider=provider,
    )

    document = {
        "appliance_id": appliance_document["_id"] if appliance_document else None,
        "appliance_snapshot": snapshot,
        "symptoms": payload.symptoms,
        "input_summary": payload.symptoms[:INPUT_SUMMARY_LENGTH],
        "ai_response": outcome.advice.model_dump(),
        "urgency": outcome.advice.urgency,
        "safety_screened": outcome.safety_screened,
        "safety_flags": list(outcome.safety_flags),
        "ai_generated": outcome.ai_generated,
        "provider": outcome.provider,
        "model": outcome.model,
        "schema_version": SCHEMA_VERSION,
        "prompt_version": PROMPT_VERSION,
        "status": "completed",
        "created_at": utcnow(),
    }
    return diagnosis_repo.create(owner_id, document)


def get_diagnosis(
    repo: DiagnosisRepository, owner_id: ObjectId, diagnosis_id: ObjectId
) -> dict[str, Any]:
    document = repo.get_by_id(owner_id, diagnosis_id)
    if document is None:
        raise _not_found()
    return document


def list_diagnoses(
    repo: DiagnosisRepository,
    owner_id: ObjectId,
    *,
    appliance_id: ObjectId | None,
    urgency: str | None,
    skip: int,
    limit: int,
    search: str | None = None,
) -> tuple[list[dict[str, Any]], int]:
    return repo.list_by_owner(
        owner_id,
        appliance_id=appliance_id,
        urgency=urgency,
        skip=skip,
        limit=limit,
        search=search,
    )


def add_feedback(
    *,
    feedback_repo: FeedbackRepository,
    diagnosis_repo: DiagnosisRepository,
    owner_id: ObjectId,
    diagnosis_id: ObjectId,
    payload: DiagnosisFeedbackRequest,
) -> dict[str, Any]:
    """Store feedback separately. Never mutates the saved diagnosis or AI output."""
    diagnosis = diagnosis_repo.get_by_id(owner_id, diagnosis_id)
    if diagnosis is None:
        raise _not_found()

    try:
        return feedback_repo.create(
            owner_id=owner_id,
            diagnosis_id=diagnosis_id,
            helpful=payload.helpful,
            corrected_category=(
                payload.corrected_category.value if payload.corrected_category else None
            ),
            note=payload.note,
        )
    except DuplicateKeyError as exc:
        raise ApiError(
            ErrorCode.CONFLICT,
            "Feedback has already been submitted for this diagnosis.",
            status_code=409,
        ) from exc


def serialize_feedback(document: dict[str, Any]) -> DiagnosisFeedbackResponse:
    return DiagnosisFeedbackResponse(
        id=str(document["_id"]),
        diagnosis_id=str(document["diagnosis_id"]),
        helpful=document["helpful"],
        corrected_category=document.get("corrected_category"),
        note=document.get("note"),
        created_at=document["created_at"],
    )
