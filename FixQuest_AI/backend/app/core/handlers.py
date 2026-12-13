"""Central exception handlers producing the shared error envelope.

Client responses never contain stack traces, exception class names, or raw
exception messages. Logs contain only safe metadata (no bodies, no secrets,
no tracebacks).
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pymongo.errors import DuplicateKeyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.errors import ApiError, ErrorCode, RateLimitError, error_payload

logger = logging.getLogger(__name__)

# status -> (code, safe message)
_HTTP_STATUS_MAP: dict[int, tuple[str, str]] = {
    400: (ErrorCode.VALIDATION_ERROR, "The request could not be processed."),
    401: (ErrorCode.UNAUTHORIZED, "Authentication required."),
    403: (ErrorCode.FORBIDDEN, "You do not have permission to perform this action."),
    404: (ErrorCode.NOT_FOUND, "Resource not found."),
    405: (ErrorCode.METHOD_NOT_ALLOWED, "Method not allowed."),
    409: (ErrorCode.CONFLICT, "The request conflicts with existing data."),
    429: (ErrorCode.RATE_LIMITED, "Too many requests."),
    503: (ErrorCode.SERVICE_UNAVAILABLE, "Service temporarily unavailable."),
}


def _request_id(request: Request) -> str | None:
    return getattr(request.state, "request_id", None)


def _json_error(
    status_code: int,
    code: str,
    message: str,
    request_id: str | None,
    details: list[dict[str, Any]] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    response_headers = dict(headers or {})
    if request_id:
        response_headers.setdefault("X-Request-ID", request_id)
    return JSONResponse(
        status_code=status_code,
        content=error_payload(code, message, details, request_id),
        headers=response_headers,
    )


def _validation_details(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    details: list[dict[str, Any]] = []
    for error in errors:
        location = [str(part) for part in error.get("loc", ())]
        while location and location[0] in {"body", "query", "path", "header", "cookie"}:
            location.pop(0)
        details.append(
            {
                "field": ".".join(location) or "body",
                "message": error.get("msg", "Invalid value."),
            }
        )
    return details


def register_exception_handlers(app: FastAPI) -> None:
    """Register all handlers on the app."""

    @app.exception_handler(ApiError)
    async def handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
        return _json_error(
            exc.status_code, exc.code, exc.message, _request_id(request), exc.details
        )

    @app.exception_handler(RateLimitError)
    async def handle_rate_limit(request: Request, exc: RateLimitError) -> JSONResponse:
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
        return _json_error(
            429, ErrorCode.RATE_LIMITED, exc.message, _request_id(request), headers=headers
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return _json_error(
            422,
            ErrorCode.VALIDATION_ERROR,
            "Request validation failed.",
            _request_id(request),
            _validation_details(list(exc.errors())),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        code, message = _HTTP_STATUS_MAP.get(
            exc.status_code, (ErrorCode.HTTP_ERROR, "The request failed.")
        )
        return _json_error(exc.status_code, code, message, _request_id(request))

    @app.exception_handler(DuplicateKeyError)
    async def handle_duplicate_key(
        request: Request, exc: DuplicateKeyError
    ) -> JSONResponse:
        return _json_error(
            409,
            ErrorCode.CONFLICT,
            "A record with these values already exists.",
            _request_id(request),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        # Log only the exception type: never the message/traceback (may contain
        # secrets or internal details).
        logger.error(
            "unhandled_exception",
            extra={"request_id": _request_id(request)},
        )
        return _json_error(
            500,
            ErrorCode.INTERNAL_ERROR,
            "An unexpected error occurred.",
            _request_id(request),
        )
