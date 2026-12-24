"""Owner-scoped AI troubleshooting conversation routes."""

from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, Query, Response

from app.ai.provider import DiagnosisProvider
from app.core.deps import (
    get_appliance_repository,
    get_conversation_repository,
    get_current_user,
    get_diagnosis_provider,
    get_diagnosis_repository,
)
from app.core.errors import ApiError, ErrorCode
from app.core.ids import is_valid_object_id, parse_object_id
from app.repositories.appliances import ApplianceRepository
from app.repositories.diagnoses import DiagnosisRepository
from app.schemas.common import PaginationParams
from app.schemas.conversations import (
    ConversationCreate,
    ConversationDetailResponse,
    ConversationExchangeRequest,
    ConversationExchangeResponse,
    ConversationListResponse,
    ConversationMessageCreate,
    ConversationMessageResponse,
)
from app.services.conversation_service import (
    add_message,
    create_conversation,
    delete_conversation,
    exchange,
    get_conversation,
    list_conversations,
)

router = APIRouter(prefix="/conversations", tags=["conversations"])


def _parse_id(value: str) -> ObjectId:
    if not is_valid_object_id(value):
        raise ApiError(ErrorCode.NOT_FOUND, "Conversation not found.", status_code=404)
    return parse_object_id(value)


@router.post("", response_model=ConversationDetailResponse, status_code=201)
def create(
    payload: ConversationCreate,
    user: dict[str, Any] = Depends(get_current_user),
    repo=Depends(get_conversation_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
) -> ConversationDetailResponse:
    conversation, _deleted = create_conversation(
        repo, appliance_repo, user["_id"], payload
    )
    return ConversationDetailResponse(**conversation.model_dump(), messages=[])


@router.get("", response_model=ConversationListResponse)
def list_items(
    pagination: PaginationParams = Depends(),
    search: str | None = Query(default=None, max_length=120),
    user: dict[str, Any] = Depends(get_current_user),
    repo=Depends(get_conversation_repository),
) -> ConversationListResponse:
    return list_conversations(
        repo,
        user["_id"],
        skip=pagination.skip,
        limit=pagination.limit,
        search=search,
    )


@router.get("/{conversation_id}", response_model=ConversationDetailResponse)
def read(
    conversation_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo=Depends(get_conversation_repository),
) -> ConversationDetailResponse:
    return get_conversation(repo, user["_id"], _parse_id(conversation_id))


@router.post(
    "/{conversation_id}/messages",
    response_model=ConversationMessageResponse,
    status_code=201,
)
def post_message(
    conversation_id: str,
    payload: ConversationMessageCreate,
    user: dict[str, Any] = Depends(get_current_user),
    repo=Depends(get_conversation_repository),
) -> ConversationMessageResponse:
    return add_message(repo, user["_id"], _parse_id(conversation_id), payload)


@router.post(
    "/{conversation_id}/exchange",
    response_model=ConversationExchangeResponse,
    status_code=201,
)
async def post_exchange(
    conversation_id: str,
    payload: ConversationExchangeRequest,
    user: dict[str, Any] = Depends(get_current_user),
    repo=Depends(get_conversation_repository),
    diagnosis_repo: DiagnosisRepository = Depends(get_diagnosis_repository),
    appliance_repo: ApplianceRepository = Depends(get_appliance_repository),
    provider: DiagnosisProvider | None = Depends(get_diagnosis_provider),
) -> ConversationExchangeResponse:
    return await exchange(
        repo,
        diagnosis_repo,
        user["_id"],
        _parse_id(conversation_id),
        payload,
        provider=provider,
        appliance_repo=appliance_repo,
    )


@router.delete("/{conversation_id}", status_code=204)
def remove(
    conversation_id: str,
    user: dict[str, Any] = Depends(get_current_user),
    repo=Depends(get_conversation_repository),
) -> Response:
    delete_conversation(repo, user["_id"], _parse_id(conversation_id))
    return Response(status_code=204)
