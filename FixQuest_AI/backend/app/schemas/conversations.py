"""AI troubleshooting conversation schemas."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.ai.schema import AIAdvice, Urgency
from app.schemas.appliances import ApplianceCategory
from app.schemas.common import UTCDateTime
from app.schemas.diagnoses import DiagnosisResponse

MAX_MESSAGE_LENGTH = 4000


class ConversationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=120)
    category: ApplianceCategory | None = None
    appliance_id: str | None = Field(default=None, max_length=64)

    @field_validator("title", "appliance_id")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ConversationMessageCreate(BaseModel):
    """Only user-authored messages may be submitted through the API.

    Assistant messages are created exclusively by the validated AI exchange
    pipeline; rejecting ``assistant`` here blocks fabricated history entries.
    """

    model_config = ConfigDict(extra="forbid")

    role: Literal["user"] = "user"
    content: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def clean_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be blank.")
        return cleaned


class ConversationExchangeRequest(BaseModel):
    """A user turn that is answered by the validated AI pipeline."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def clean_content(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be blank.")
        return cleaned


class ConversationMessageResponse(BaseModel):
    id: str
    role: str
    content: str
    diagnosis_id: str | None = None
    ai_response: AIAdvice | None = None
    urgency: Urgency | None = None
    safety_flags: list[str] = Field(default_factory=list)
    ai_generated: bool | None = None
    created_at: UTCDateTime


class ConversationResponse(BaseModel):
    id: str
    title: str
    category: ApplianceCategory | None = None
    appliance_id: str | None = None
    message_count: int
    created_at: UTCDateTime
    updated_at: UTCDateTime


class ConversationDetailResponse(ConversationResponse):
    messages: list[ConversationMessageResponse]


class ConversationExchangeResponse(BaseModel):
    user_message: ConversationMessageResponse
    assistant_message: ConversationMessageResponse
    diagnosis: DiagnosisResponse


class ConversationListResponse(BaseModel):
    """Latest conversations plus an explicit retention notice for the UI."""

    items: list[ConversationResponse]
    total: int
    retention_limit: int
    retention_notice: str
