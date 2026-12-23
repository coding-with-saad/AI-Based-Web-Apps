"""AI troubleshooting conversation business logic with a 10-conversation cap."""

from __future__ import annotations

from typing import Any

from bson import ObjectId

from app.ai.provider import DiagnosisProvider
from app.ai.prompt import PROMPT_VERSION
from app.ai.schema import AIAdvice, SCHEMA_VERSION
from app.core.errors import ApiError, ErrorCode
from app.core.time import utcnow
from app.repositories.conversations import ConversationRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.repositories.firestore_repositories import FirestoreConversationRepository
from app.schemas.conversations import (
    MAX_MESSAGE_LENGTH,
    ConversationCreate,
    ConversationDetailResponse,
    ConversationExchangeRequest,
    ConversationExchangeResponse,
    ConversationListResponse,
    ConversationMessageCreate,
    ConversationMessageResponse,
    ConversationResponse,
)
from app.schemas.diagnoses import INPUT_SUMMARY_LENGTH
from app.services.diagnosis_history_service import serialize_diagnosis
from app.services.diagnosis_service import generate_diagnosis

RETENTION_NOTICE = (
    "Only your latest 10 AI troubleshooting conversations are retained. "
    "Creating an 11th conversation permanently removes the oldest one."
)

# Only a compact tail of the conversation is sent back as model context.
_CONTEXT_MESSAGES = 6
_CONTEXT_CHARS = 1200
# Full latest user message plus bounded context and prompt wrapper.
_MAX_PROMPT_CHARS = _CONTEXT_CHARS + MAX_MESSAGE_LENGTH + 128

ConversationRepo = ConversationRepository | FirestoreConversationRepository


def retention_limit(repo: ConversationRepo) -> int:
    return int(getattr(repo, "limit", 10))


def _not_found() -> ApiError:
    return ApiError(
        ErrorCode.NOT_FOUND, "Conversation not found.", status_code=404
    )


def serialize_conversation(document: dict[str, Any]) -> ConversationResponse:
    category = document.get("category")
    return ConversationResponse(
        id=str(document["_id"]),
        title=document.get("title") or "Troubleshooting session",
        category=category,
        message_count=int(document.get("message_count", 0)),
        created_at=document["created_at"],
        updated_at=document["updated_at"],
    )


def serialize_message(document: dict[str, Any]) -> ConversationMessageResponse:
    diagnosis_id = document.get("diagnosis_id")
    raw_advice = document.get("ai_response")
    urgency = document.get("urgency")
    return ConversationMessageResponse(
        id=str(document["_id"]),
        role=document.get("role", "user"),
        content=document["content"],
        diagnosis_id=str(diagnosis_id) if diagnosis_id else None,
        ai_response=AIAdvice.model_validate(raw_advice) if raw_advice else None,
        urgency=urgency,
        safety_flags=list(document.get("safety_flags") or []),
        ai_generated=document.get("ai_generated"),
        created_at=document["created_at"],
    )


def create_conversation(
    repo: ConversationRepo,
    owner_id: ObjectId,
    payload: ConversationCreate,
) -> tuple[ConversationResponse, str | None]:
    data = {
        "title": payload.title or "Troubleshooting session",
        "category": payload.category.value if payload.category else None,
    }
    document, deleted_id = repo.create_with_retention(owner_id, data)
    return serialize_conversation(document), deleted_id


def list_conversations(
    repo: ConversationRepo,
    owner_id: ObjectId,
    *,
    skip: int,
    limit: int,
) -> ConversationListResponse:
    documents, total = repo.list_by_owner(owner_id, skip=skip, limit=limit)
    return ConversationListResponse(
        items=[serialize_conversation(document) for document in documents],
        total=total,
        retention_limit=retention_limit(repo),
        retention_notice=RETENTION_NOTICE,
    )


def get_conversation(
    repo: ConversationRepo, owner_id: ObjectId, conversation_id: ObjectId
) -> ConversationDetailResponse:
    document = repo.get_by_id(owner_id, conversation_id)
    if document is None:
        raise _not_found()
    messages = [
        serialize_message(message)
        for message in repo.list_messages(owner_id, conversation_id)
    ]
    base = serialize_conversation(document)
    return ConversationDetailResponse(**base.model_dump(), messages=messages)


def add_message(
    repo: ConversationRepo,
    owner_id: ObjectId,
    conversation_id: ObjectId,
    payload: ConversationMessageCreate,
) -> ConversationMessageResponse:
    message = repo.add_message(
        owner_id,
        conversation_id,
        {"role": payload.role, "content": payload.content},
    )
    if message is None:
        raise _not_found()
    return serialize_message(message)


async def exchange(
    repo: ConversationRepo,
    diagnosis_repo: DiagnosisRepository,
    owner_id: ObjectId,
    conversation_id: ObjectId,
    payload: ConversationExchangeRequest,
    provider: DiagnosisProvider | None = None,
) -> ConversationExchangeResponse:
    """Answer one user turn through the validated AI pipeline.

    The user message, the assistant message, and a saved diagnosis record are
    written only after the AI response has been validated and safety-screened.
    If the provider is unavailable, nothing is fabricated and nothing is saved.
    """
    conversation = repo.get_by_id(owner_id, conversation_id)
    if conversation is None:
        raise _not_found()

    history = repo.list_messages(owner_id, conversation_id)
    context = "\n".join(
        f"{message.get('role', 'user')}: {message.get('content', '')}"
        for message in history[-_CONTEXT_MESSAGES:]
    )[-_CONTEXT_CHARS:]
    prompt = payload.content
    if context:
        prompt = (
            "Earlier troubleshooting conversation (context only, do not repeat):\n"
            f"{context}\n\nLatest user message:\n{payload.content}"
        )

    outcome = await generate_diagnosis(
        symptoms=prompt,
        category=conversation.get("category"),
        provider=provider,
        max_input_length=_MAX_PROMPT_CHARS,
    )

    diagnosis_document = {
        "appliance_id": None,
        "appliance_snapshot": None,
        "conversation_id": conversation_id,
        "symptoms": payload.content,
        "input_summary": payload.content[:INPUT_SUMMARY_LENGTH],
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
    diagnosis = diagnosis_repo.create(owner_id, diagnosis_document)

    user_message = repo.add_message(
        owner_id, conversation_id, {"role": "user", "content": payload.content}
    )
    if user_message is None:
        raise _not_found()

    assistant_message = repo.add_message(
        owner_id,
        conversation_id,
        {
            "role": "assistant",
            "content": outcome.advice.summary,
            "diagnosis_id": diagnosis["_id"],
            "ai_response": outcome.advice.model_dump(),
            "urgency": outcome.advice.urgency,
            "safety_flags": list(outcome.safety_flags),
            "ai_generated": outcome.ai_generated,
        },
    )
    if assistant_message is None:
        raise _not_found()

    return ConversationExchangeResponse(
        user_message=serialize_message(user_message),
        assistant_message=serialize_message(assistant_message),
        diagnosis=serialize_diagnosis(diagnosis),
    )


def delete_conversation(
    repo: ConversationRepo, owner_id: ObjectId, conversation_id: ObjectId
) -> None:
    if not repo.delete_by_owner(owner_id, conversation_id):
        raise _not_found()
