"""Strict AI response schema (the only shape the backend will accept)."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Urgency = Literal["low", "medium", "high", "emergency"]
Likelihood = Literal["low", "medium", "high"]

SCHEMA_VERSION = "ai-advice-v1"

AdviceListItem = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=1000),
]


class PossibleCause(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=200)
    explanation: str = Field(min_length=1, max_length=1000)
    likelihood_label: Likelihood


class AIAdvice(BaseModel):
    """Validated AI advice. All fields required; arrays are bounded."""

    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1, max_length=2000)
    possible_causes: list[PossibleCause] = Field(default_factory=list, max_length=10)
    safe_checks: list[AdviceListItem] = Field(default_factory=list, max_length=15)
    urgency: Urgency
    safety_warnings: list[AdviceListItem] = Field(default_factory=list, max_length=15)
    recommended_next_steps: list[AdviceListItem] = Field(default_factory=list, max_length=15)
    professional_help_recommended: bool
    disclaimer: str = Field(min_length=1, max_length=1000)


class DiagnosisOutcome(BaseModel):
    """Result returned by the diagnosis service (AI or deterministic safety)."""

    advice: AIAdvice
    safety_flags: list[str] = Field(default_factory=list)
    safety_screened: bool = True
    ai_generated: bool = True
    provider: str
    model: str
