"""Shared schemas: UTC datetime, error envelope, pagination."""

from datetime import datetime
from typing import Annotated, Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel, PlainSerializer

from app.core.time import to_iso_utc


def _serialize_utc(value: datetime) -> str:
    return to_iso_utc(value)


# Use this type in response models to serialize datetimes as `...Z`.
UTCDateTime = Annotated[datetime, PlainSerializer(_serialize_utc, return_type=str)]


class ErrorDetail(BaseModel):
    field: str
    message: str


class ErrorBody(BaseModel):
    code: str
    message: str
    details: list[ErrorDetail] | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody
    request_id: str | None = None


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    page: int
    page_size: int
    total: int
    total_pages: int


class PaginationParams:
    """Bounded pagination query params (page >= 1, 1 <= page_size <= 100)."""

    def __init__(
        self,
        page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=100),
    ) -> None:
        self.page = page
        self.page_size = page_size

    @property
    def skip(self) -> int:
        return (self.page - 1) * self.page_size

    @property
    def limit(self) -> int:
        return self.page_size


def build_page(items: list[T], total: int, params: PaginationParams) -> Page[T]:
    """Build a paginated envelope from already-fetched items and a total."""
    total_pages = (total + params.page_size - 1) // params.page_size if total else 0
    return Page[T](
        items=items,
        page=params.page,
        page_size=params.page_size,
        total=total,
        total_pages=total_pages,
    )
