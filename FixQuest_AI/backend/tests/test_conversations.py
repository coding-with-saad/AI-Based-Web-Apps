"""AI conversation retention, ownership, and concurrency tests."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.ai.provider import DiagnosisProvider
from app.core.deps import get_data_backend, get_db, get_diagnosis_provider
from app.main import app
from app.repositories.firestore_repositories import FirestoreConversationRepository
from fakes.firestore import FakeFirestoreBackend

BASE = "/api/v1/conversations"
EMAILS = iter(f"conv{i}@example.com" for i in range(1, 200))


@pytest.fixture()
def backend() -> FakeFirestoreBackend:
    return FakeFirestoreBackend()


class _FakeProvider(DiagnosisProvider):
    name = "fake"

    def __init__(self) -> None:
        self.calls = 0
        self.last_symptoms: str | None = None

    async def generate(self, *, symptoms, category=None, appliance_context=None):
        self.calls += 1
        self.last_symptoms = symptoms
        return {
            "summary": "Restricted airflow is a likely contributor.",
            "possible_causes": [
                {
                    "title": "Dirty filter",
                    "explanation": "A clogged filter reduces cooling and airflow.",
                    "likelihood_label": "medium",
                }
            ],
            "safe_checks": ["Clean the filter with the appliance powered off."],
            "urgency": "low",
            "safety_warnings": ["Do not open electrical panels."],
            "recommended_next_steps": ["Contact a technician if it persists."],
            "professional_help_recommended": False,
            "disclaimer": "Advisory only, not a confirmed diagnosis.",
        }


@pytest.fixture()
def provider() -> _FakeProvider:
    return _FakeProvider()


@pytest.fixture()
def client(backend, provider):
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_data_backend] = lambda: backend
    app.dependency_overrides[get_diagnosis_provider] = lambda: provider
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def _register(client: TestClient, email: str | None = None) -> dict:
    email = email or next(EMAILS)
    password = "ExamplePass123"
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Chat User"},
    )
    assert response.status_code == 201, response.text
    login = client.post(
        "/api/v1/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200, login.text
    return {
        "id": response.json()["id"],
        "headers": {"Authorization": f"Bearer {login.json()['access_token']}"},
    }


def test_retention_keeps_latest_ten_and_deletes_oldest(client) -> None:
    owner = _register(client)
    created_ids: list[str] = []
    for index in range(12):
        response = client.post(
            BASE, json={"title": f"Session {index}"}, headers=owner["headers"]
        )
        assert response.status_code == 201, response.text
        created_ids.append(response.json()["id"])

    listed = client.get(BASE, headers=owner["headers"])
    assert listed.status_code == 200
    body = listed.json()
    assert body["total"] == 10
    assert body["retention_limit"] == 10
    assert "latest 10" in body["retention_notice"]

    remaining = {item["id"] for item in body["items"]}
    # The two oldest sessions were evicted; the ten newest remain.
    assert created_ids[0] not in remaining
    assert created_ids[1] not in remaining
    for conversation_id in created_ids[2:]:
        assert conversation_id in remaining


def test_conversations_are_owner_isolated(client) -> None:
    owner = _register(client)
    other = _register(client)
    created = client.post(
        BASE, json={"title": "Private session"}, headers=owner["headers"]
    )
    assert created.status_code == 201
    conversation_id = created.json()["id"]

    assert (
        client.get(f"{BASE}/{conversation_id}", headers=other["headers"]).status_code
        == 404
    )
    assert (
        client.delete(
            f"{BASE}/{conversation_id}", headers=other["headers"]
        ).status_code
        == 404
    )
    assert client.get(BASE, headers=other["headers"]).json()["total"] == 0


def test_messages_round_trip_and_cross_user_write_is_denied(client) -> None:
    owner = _register(client)
    other = _register(client)
    conversation = client.post(
        BASE, json={"title": "AC not cooling"}, headers=owner["headers"]
    ).json()

    posted = client.post(
        f"{BASE}/{conversation['id']}/messages",
        json={"role": "user", "content": "The AC runs but does not cool."},
        headers=owner["headers"],
    )
    assert posted.status_code == 201, posted.text

    detail = client.get(
        f"{BASE}/{conversation['id']}", headers=owner["headers"]
    ).json()
    assert detail["message_count"] == 1
    assert detail["messages"][0]["content"].startswith("The AC runs")

    denied = client.post(
        f"{BASE}/{conversation['id']}/messages",
        json={"role": "user", "content": "Injected"},
        headers=other["headers"],
    )
    assert denied.status_code == 404


def test_exchange_saves_messages_and_structured_diagnosis(client, provider) -> None:
    owner = _register(client)
    conversation = client.post(
        BASE, json={"title": "AC not cooling"}, headers=owner["headers"]
    ).json()

    reply = client.post(
        f"{BASE}/{conversation['id']}/exchange",
        json={"content": "The AC runs but the room stays warm."},
        headers=owner["headers"],
    )
    assert reply.status_code == 201, reply.text
    body = reply.json()
    assert body["user_message"]["role"] == "user"
    assert body["assistant_message"]["role"] == "assistant"
    assert body["assistant_message"]["ai_response"]["summary"].startswith(
        "Restricted airflow"
    )
    assert body["assistant_message"]["diagnosis_id"] == body["diagnosis"]["id"]
    assert body["diagnosis"]["ai_generated"] is True
    assert provider.calls == 1

    detail = client.get(
        f"{BASE}/{conversation['id']}", headers=owner["headers"]
    ).json()
    assert detail["message_count"] == 2
    assert [message["role"] for message in detail["messages"]] == [
        "user",
        "assistant",
    ]
    # The saved diagnosis is owner-scoped and can receive feedback.
    diagnosis_id = body["diagnosis"]["id"]
    assert (
        client.get(
            f"/api/v1/diagnoses/{diagnosis_id}", headers=owner["headers"]
        ).status_code
        == 200
    )
    feedback = client.post(
        f"/api/v1/diagnoses/{diagnosis_id}/feedback",
        json={"helpful": True},
        headers=owner["headers"],
    )
    assert feedback.status_code == 201, feedback.text


def test_exchange_is_owner_isolated(client, provider) -> None:
    owner = _register(client)
    other = _register(client)
    conversation = client.post(
        BASE, json={"title": "Private"}, headers=owner["headers"]
    ).json()

    denied = client.post(
        f"{BASE}/{conversation['id']}/exchange",
        json={"content": "Injected"},
        headers=other["headers"],
    )
    assert denied.status_code == 404
    assert provider.calls == 0


def test_exchange_screens_full_long_message_beyond_context_limit(
    client, provider
) -> None:
    owner = _register(client)
    conversation = client.post(
        BASE, json={"title": "Long message"}, headers=owner["headers"]
    ).json()
    content = ("The unit rattles. " * 120) + " There is smoke coming from the back."
    assert 1900 < len(content) <= 4000

    reply = client.post(
        f"{BASE}/{conversation['id']}/exchange",
        json={"content": content},
        headers=owner["headers"],
    )
    assert reply.status_code == 201, reply.text
    body = reply.json()
    assert "smoke" in body["diagnosis"]["safety_flags"]
    assert body["diagnosis"]["urgency"] == "emergency"
    assert body["assistant_message"]["safety_flags"] == ["smoke"]
    assert provider.last_symptoms is not None
    assert "smoke coming from the back" in provider.last_symptoms


def test_deleting_conversation_removes_firestore_message_subcollection(
    client, backend
) -> None:
    owner = _register(client)
    conversation = client.post(
        BASE, json={"title": "Delete me"}, headers=owner["headers"]
    ).json()
    posted = client.post(
        f"{BASE}/{conversation['id']}/messages",
        json={"role": "user", "content": "Please remove this message."},
        headers=owner["headers"],
    )
    assert posted.status_code == 201
    messages_path = (
        f"users/{owner['id']}/conversations/{conversation['id']}/messages"
    )
    assert len(backend.documents(messages_path)) == 1

    deleted = client.delete(
        f"{BASE}/{conversation['id']}", headers=owner["headers"]
    )
    assert deleted.status_code == 204
    assert backend.documents(messages_path) == []


def test_retention_eviction_removes_evicted_firestore_messages(
    client, backend
) -> None:
    owner = _register(client)
    first = client.post(
        BASE, json={"title": "Oldest"}, headers=owner["headers"]
    ).json()
    posted = client.post(
        f"{BASE}/{first['id']}/messages",
        json={"role": "user", "content": "Old message."},
        headers=owner["headers"],
    )
    assert posted.status_code == 201
    messages_path = f"users/{owner['id']}/conversations/{first['id']}/messages"
    assert len(backend.documents(messages_path)) == 1

    for index in range(10):
        created = client.post(
            BASE, json={"title": f"Session {index}"}, headers=owner["headers"]
        )
        assert created.status_code == 201

    assert backend.get(f"users/{owner['id']}/conversations", first["id"]) is None
    assert backend.documents(messages_path) == []


def test_exchange_without_provider_saves_nothing(backend) -> None:
    class _Unavailable(DiagnosisProvider):
        name = "unavailable"

        async def generate(self, *, symptoms, category=None, appliance_context=None):
            from app.ai.errors import AIProviderError

            raise AIProviderError("down")

    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_data_backend] = lambda: backend
    app.dependency_overrides[get_diagnosis_provider] = lambda: _Unavailable()
    try:
        with TestClient(app) as test_client:
            owner = _register(test_client)
            conversation = test_client.post(
                BASE, json={"title": "No AI"}, headers=owner["headers"]
            ).json()
            response = test_client.post(
                f"{BASE}/{conversation['id']}/exchange",
                json={"content": "It is not cooling."},
                headers=owner["headers"],
            )
            detail = test_client.get(
                f"{BASE}/{conversation['id']}", headers=owner["headers"]
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "AI_UNAVAILABLE"
    # Saving is skipped when no honest AI answer exists.
    assert detail.status_code == 200
    assert detail.json()["message_count"] == 0


def test_repository_limit_is_atomic_under_concurrency(backend) -> None:
    repo = FirestoreConversationRepository(backend, limit=10)
    owner_id = ObjectId()

    def create(index: int) -> str:
        _, deleted = repo.create_with_retention(
            owner_id, {"title": f"Concurrent {index}"}
        )
        return deleted or ""

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(create, range(25)))

    documents, total = repo.list_by_owner(owner_id, skip=0, limit=100)
    assert total == 10
    assert len(documents) == 10
    # The first ten creations had room; the remaining fifteen each evicted one.
    assert sum(1 for value in results if value) == 15


def test_demo_account_uses_the_same_retention(backend) -> None:
    repo = FirestoreConversationRepository(backend, limit=10)
    demo_owner = ObjectId()
    for index in range(11):
        repo.create_with_retention(demo_owner, {"title": f"Demo {index}"})
    _, total = repo.list_by_owner(demo_owner, skip=0, limit=100)
    assert total == 10
