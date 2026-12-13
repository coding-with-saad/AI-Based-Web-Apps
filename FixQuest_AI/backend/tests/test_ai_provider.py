"""AI provider tests using a mocked HTTP transport (no real key/network)."""

import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest

from app.ai.errors import AIOutputError, AIProviderError, MissingAIKeyError
from app.ai.provider import OpenAICompatibleProvider, build_provider


def _settings(**overrides):
    values = {
        "ai_provider": "test_provider",
        "ai_api_key": "test-key-not-real",
        "ai_model": "test-model",
        "ai_base_url": "https://example.test/v1",
        "ai_timeout_seconds": 5,
        "ai_max_retries": 0,
    }
    values.update(overrides)
    return SimpleNamespace(**values)


def _valid_content() -> str:
    return json.dumps(
        {
            "summary": "Example.",
            "possible_causes": [],
            "safe_checks": ["Check the filter."],
            "urgency": "low",
            "safety_warnings": [],
            "recommended_next_steps": ["Contact a technician."],
            "professional_help_recommended": False,
            "disclaimer": "Advisory only.",
        }
    )


def _run(coro):
    return asyncio.run(coro)


def test_valid_response_is_parsed() -> None:
    async def scenario():
        transport = httpx.MockTransport(
            lambda request: httpx.Response(
                200, json={"choices": [{"message": {"content": _valid_content()}}]}
            )
        )
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            return await provider.generate(symptoms="Not cooling")

    raw = _run(scenario())
    assert raw["urgency"] == "low"


def test_authorization_header_and_endpoint_are_used() -> None:
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["auth"] = request.headers.get("Authorization")
        captured["url"] = str(request.url)
        return httpx.Response(200, json={"choices": [{"message": {"content": _valid_content()}}]})

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            await provider.generate(symptoms="Not cooling")

    _run(scenario())
    assert captured["auth"] == "Bearer test-key-not-real"
    assert captured["url"].endswith("/chat/completions")


def test_malformed_content_json_raises_output_error() -> None:
    async def scenario():
        transport = httpx.MockTransport(
            lambda request: httpx.Response(200, json={"choices": [{"message": {"content": "not json"}}]})
        )
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            await provider.generate(symptoms="Not cooling")

    with pytest.raises(AIOutputError):
        _run(scenario())


def test_non_object_content_raises_output_error() -> None:
    async def scenario():
        transport = httpx.MockTransport(
            lambda request: httpx.Response(200, json={"choices": [{"message": {"content": "[1, 2]"}}]})
        )
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            await provider.generate(symptoms="Not cooling")

    with pytest.raises(AIOutputError):
        _run(scenario())


def test_http_error_raises_provider_error_without_key_leak() -> None:
    async def scenario():
        transport = httpx.MockTransport(lambda request: httpx.Response(500, json={"error": "boom"}))
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            await provider.generate(symptoms="Not cooling")

    with pytest.raises(AIProviderError) as exc:
        _run(scenario())
    assert "test-key-not-real" not in str(exc.value)


def test_malformed_envelope_raises_provider_error() -> None:
    async def scenario():
        transport = httpx.MockTransport(lambda request: httpx.Response(200, json={"unexpected": True}))
        async with httpx.AsyncClient(transport=transport) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            await provider.generate(symptoms="Not cooling")

    with pytest.raises(AIProviderError):
        _run(scenario())


def test_network_timeout_raises_provider_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = OpenAICompatibleProvider(_settings(), client=client)
            await provider.generate(symptoms="Not cooling")

    with pytest.raises(AIProviderError):
        _run(scenario())


def test_build_provider_requires_key_and_model() -> None:
    with pytest.raises(MissingAIKeyError):
        build_provider(_settings(ai_api_key=""))
    with pytest.raises(MissingAIKeyError):
        build_provider(_settings(ai_model=""))


def test_build_provider_returns_configured_provider() -> None:
    provider = build_provider(_settings())
    assert isinstance(provider, OpenAICompatibleProvider)
    assert provider.name == "test_provider"
