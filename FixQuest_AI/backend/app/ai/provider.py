"""Configurable, server-side AI diagnosis provider.

The default implementation targets OpenAI-compatible chat-completions APIs.
Keys and model configuration are read from server-side settings only.
"""

from __future__ import annotations

import json
from abc import ABC, abstractmethod
from typing import Any

import httpx

from app.ai.errors import AIOutputError, AIProviderError, MissingAIKeyError
from app.ai.prompt import SYSTEM_PROMPT, build_user_prompt
from app.core.config import Settings, get_settings


class DiagnosisProvider(ABC):
    """Replaceable provider interface."""

    @property
    @abstractmethod
    def name(self) -> str:
        """Provider identifier for diagnostics (never includes secrets)."""

    @abstractmethod
    async def generate(
        self,
        *,
        symptoms: str,
        category: str | None = None,
        appliance_context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Return a raw JSON-compatible dict. Validation happens in the service."""


class OpenAICompatibleProvider(DiagnosisProvider):
    """OpenAI-compatible chat-completions provider using async HTTP."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient | None = None) -> None:
        self._settings = settings
        self._client = client

    @property
    def name(self) -> str:
        return self._settings.ai_provider or "openai_compatible"

    async def generate(
        self,
        *,
        symptoms: str,
        category: str | None = None,
        appliance_context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload = {
            "model": self._settings.ai_model,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": build_user_prompt(
                        symptoms=symptoms,
                        category=category,
                        appliance_context=appliance_context,
                    ),
                },
            ],
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
        }
        headers = {"Authorization": f"Bearer {self._settings.ai_api_key}"}
        url = self._settings.ai_base_url.rstrip("/") + "/chat/completions"

        owns_client = self._client is None
        client = self._client or httpx.AsyncClient(timeout=float(self._settings.ai_timeout_seconds))
        try:
            try:
                response = await client.post(url, json=payload, headers=headers)
            except httpx.HTTPError as exc:
                raise AIProviderError("AI provider request failed.") from exc
        finally:
            if owns_client:
                await client.aclose()

        if response.status_code != 200:
            raise AIProviderError("AI provider returned an error status.")

        try:
            body = response.json()
        except ValueError as exc:
            raise AIProviderError("AI provider returned invalid JSON.") from exc

        try:
            content = body["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIProviderError("AI provider response was malformed.") from exc

        if not isinstance(content, str) or not content.strip():
            raise AIProviderError("AI provider returned empty content.")

        try:
            parsed = json.loads(content)
        except json.JSONDecodeError as exc:
            raise AIOutputError("AI provider content was not valid JSON.") from exc

        if not isinstance(parsed, dict):
            raise AIOutputError("AI provider content must be a JSON object.")
        return parsed


def build_provider(settings: Settings | None = None) -> DiagnosisProvider:
    """Build the configured provider. Raises when key/model are missing."""
    active = settings or get_settings()
    if not active.ai_api_key or not active.ai_model:
        raise MissingAIKeyError("AI provider is not configured.")
    return OpenAICompatibleProvider(active)
