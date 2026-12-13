"""Error envelope, exception handler, and request ID tests."""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.core.errors import ApiError, RateLimitError
from app.core.handlers import register_exception_handlers
from app.core.middleware import RequestContextMiddleware


class Payload(BaseModel):
    name: str = Field(min_length=1)


def build_app() -> FastAPI:
    app = FastAPI()

    @app.get("/missing")
    def missing() -> None:
        raise HTTPException(status_code=404)

    @app.get("/unauthorized")
    def unauthorized() -> None:
        raise HTTPException(status_code=401)

    @app.get("/forbidden")
    def forbidden() -> None:
        raise HTTPException(status_code=403)

    @app.get("/api-error")
    def api_error() -> None:
        raise ApiError("NOT_FOUND", "Thing not found.", status_code=404)

    @app.get("/rate-limited")
    def rate_limited() -> None:
        raise RateLimitError("Slow down.", retry_after=30)

    @app.get("/duplicate")
    def duplicate() -> None:
        raise DuplicateKeyError("dup-key")

    @app.get("/boom")
    def boom() -> None:
        raise ZeroDivisionError("secret internal detail")

    @app.post("/validate")
    def validate(body: Payload) -> dict:
        return {"name": body.name}

    @app.get("/ok")
    def ok() -> dict:
        return {"ok": True}

    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)
    return app


@pytest.fixture()
def client() -> TestClient:
    return TestClient(build_app(), raise_server_exceptions=False)


def test_validation_error_shape_and_no_input_leak(client: TestClient) -> None:
    response = client.post("/validate", json={"name": "", "password": "supersecret"})
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert isinstance(body["error"]["details"], list)
    assert body["error"]["details"][0]["field"] == "name"
    assert "supersecret" not in response.text


def test_not_found(client: TestClient) -> None:
    response = client.get("/missing")
    assert response.status_code == 404
    assert response.json()["error"] == {"code": "NOT_FOUND", "message": "Resource not found."}


def test_unauthorized_and_forbidden(client: TestClient) -> None:
    assert client.get("/unauthorized").json()["error"]["code"] == "UNAUTHORIZED"
    assert client.get("/forbidden").json()["error"]["code"] == "FORBIDDEN"


def test_api_error(client: TestClient) -> None:
    response = client.get("/api-error")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_rate_limit_has_retry_after(client: TestClient) -> None:
    response = client.get("/rate-limited")
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "RATE_LIMITED"
    assert response.headers["Retry-After"] == "30"


def test_duplicate_key_maps_to_conflict(client: TestClient) -> None:
    response = client.get("/duplicate")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "CONFLICT"


def test_unexpected_error_hides_internals(client: TestClient) -> None:
    response = client.get("/boom")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "ZeroDivision" not in response.text
    assert "secret internal detail" not in response.text
    assert "Traceback" not in response.text


def test_request_id_generated_and_matches_body(client: TestClient) -> None:
    response = client.get("/missing")
    request_id = response.headers["X-Request-ID"]
    assert request_id
    assert response.json()["request_id"] == request_id


def test_request_id_echoed_when_valid(client: TestClient) -> None:
    response = client.get("/ok", headers={"X-Request-ID": "trace-123"})
    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "trace-123"


def test_invalid_request_id_is_replaced(client: TestClient) -> None:
    response = client.get("/ok", headers={"X-Request-ID": "bad id with spaces"})
    assert response.headers["X-Request-ID"] != "bad id with spaces"
