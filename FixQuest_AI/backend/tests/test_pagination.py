"""Bounded pagination tests."""

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.handlers import register_exception_handlers
from app.core.middleware import RequestContextMiddleware
from app.schemas.common import PaginationParams, build_page


def build_app() -> FastAPI:
    app = FastAPI()

    @app.get("/items")
    def items(params: PaginationParams = Depends()) -> dict:
        return {"page": params.page, "page_size": params.page_size, "skip": params.skip}

    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)
    return app


client = TestClient(build_app())


def test_defaults() -> None:
    body = client.get("/items").json()
    assert body == {"page": 1, "page_size": 20, "skip": 0}


def test_skip_calculation() -> None:
    body = client.get("/items?page=3&page_size=10").json()
    assert body == {"page": 3, "page_size": 10, "skip": 20}


def test_out_of_range_values_rejected() -> None:
    assert client.get("/items?page=0").status_code == 422
    assert client.get("/items?page_size=0").status_code == 422
    assert client.get("/items?page_size=101").status_code == 422
    assert client.get("/items?page_size=100").status_code == 200


def test_build_page_envelope() -> None:
    params = PaginationParams(page=2, page_size=10)
    page = build_page([1, 2, 3], total=25, params=params)
    assert page.page == 2
    assert page.page_size == 10
    assert page.total == 25
    assert page.total_pages == 3
    assert page.items == [1, 2, 3]


def test_build_page_empty_total() -> None:
    page = build_page([], total=0, params=PaginationParams(page=1, page_size=20))
    assert page.total_pages == 0
