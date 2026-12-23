"""AI diagnosis orchestration: validation, retries, safety, graceful failure."""

from __future__ import annotations

import asyncio
from typing import Any

from pydantic import ValidationError

from app.ai.errors import AIError, AIOutputError, AIProviderError
from app.ai.provider import DiagnosisProvider, build_provider
from app.ai.safety import (
    apply_safety_override,
    build_safety_only_advice,
    find_blocked_advice,
    screen_symptoms,
)
from app.ai.schema import AIAdvice, DiagnosisOutcome
from app.core.config import get_settings
from app.core.errors import ApiError, ErrorCode
from app.schemas.diagnoses import MAX_SYMPTOMS_LENGTH

_MAX_RETRY_CAP = 5
_BACKOFF_BASE_SECONDS = 0.1


def _validate_output(raw: dict[str, Any]) -> AIAdvice:
    try:
        return AIAdvice.model_validate(raw)
    except ValidationError as exc:
        raise AIOutputError("AI output failed schema validation.") from exc


async def _call_with_retries(
    provider: DiagnosisProvider,
    *,
    symptoms: str,
    category: str | None,
    appliance_context: dict[str, Any] | None,
    timeout_seconds: float,
    max_retries: int,
) -> dict[str, Any]:
    attempts = max(1, max_retries + 1)
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            return await asyncio.wait_for(
                provider.generate(
                    symptoms=symptoms,
                    category=category,
                    appliance_context=appliance_context,
                ),
                timeout=timeout_seconds,
            )
        except asyncio.TimeoutError as exc:
            last_error = exc
        except AIProviderError as exc:
            last_error = exc
        if attempt < attempts - 1:
            await asyncio.sleep(min(_BACKOFF_BASE_SECONDS * (2**attempt), 1.0))
    raise AIProviderError("AI provider failed after retries.") from last_error


def _unavailable() -> ApiError:
    return ApiError(
        ErrorCode.AI_UNAVAILABLE,
        "AI diagnosis is temporarily unavailable.",
        status_code=503,
    )


def _validate_symptoms(
    symptoms: str, *, max_length: int = MAX_SYMPTOMS_LENGTH
) -> str:
    cleaned = symptoms.strip()
    if not cleaned:
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            "Symptoms are required.",
            status_code=422,
            details=[{"field": "symptoms", "message": "This field is required."}],
        )
    if len(cleaned) > max_length:
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            f"Symptoms must be at most {max_length} characters.",
            status_code=422,
            details=[
                {
                    "field": "symptoms",
                    "message": f"Must be at most {max_length} characters.",
                }
            ],
        )
    return cleaned


async def generate_diagnosis(
    *,
    symptoms: str,
    category: str | None = None,
    appliance_context: dict[str, Any] | None = None,
    provider: DiagnosisProvider | None = None,
    timeout_seconds: float | None = None,
    max_retries: int | None = None,
    max_input_length: int = MAX_SYMPTOMS_LENGTH,
) -> DiagnosisOutcome:
    """Generate validated, safety-screened advice or fail safely.

    - Missing key / provider error / timeout / malformed output never fabricates
      an AI diagnosis.
    - If the input itself signals a hazard, a deterministic safety-only response
      is returned instead (clearly marked `ai_generated=False`).
    """
    cleaned = _validate_symptoms(symptoms, max_length=max_input_length)
    pre_screen = screen_symptoms(cleaned)

    settings = get_settings()
    timeout = float(timeout_seconds if timeout_seconds is not None else settings.ai_timeout_seconds)
    retries = max_retries if max_retries is not None else settings.ai_max_retries
    retries = max(0, min(int(retries), _MAX_RETRY_CAP))

    try:
        active_provider = provider or build_provider(settings)
        raw = await _call_with_retries(
            active_provider,
            symptoms=cleaned,
            category=category,
            appliance_context=appliance_context,
            timeout_seconds=timeout,
            max_retries=retries,
        )
        advice = _validate_output(raw)
        if find_blocked_advice(advice):
            raise AIOutputError("AI output contained blocked advice.")

        if pre_screen.is_hazardous:
            advice = apply_safety_override(advice, pre_screen.flags)

        return DiagnosisOutcome(
            advice=advice,
            safety_flags=list(pre_screen.flags),
            safety_screened=True,
            ai_generated=True,
            provider=active_provider.name,
            model=settings.ai_model,
        )
    except (AIError, asyncio.TimeoutError):
        if pre_screen.is_hazardous:
            return DiagnosisOutcome(
                advice=build_safety_only_advice(pre_screen.flags),
                safety_flags=list(pre_screen.flags),
                safety_screened=True,
                ai_generated=False,
                provider="safety_rules",
                model="deterministic",
            )
        raise _unavailable() from None
