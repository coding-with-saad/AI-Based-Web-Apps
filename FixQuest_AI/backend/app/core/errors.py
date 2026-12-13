"""Application error types and the shared error payload shape."""

from typing import Any


class ErrorCode:
    """Stable, machine-readable error codes."""

    VALIDATION_ERROR = "VALIDATION_ERROR"
    UNAUTHORIZED = "UNAUTHORIZED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    CONFLICT = "CONFLICT"
    RATE_LIMITED = "RATE_LIMITED"
    METHOD_NOT_ALLOWED = "METHOD_NOT_ALLOWED"
    SERVICE_UNAVAILABLE = "SERVICE_UNAVAILABLE"
    INTERNAL_ERROR = "INTERNAL_ERROR"
    AI_UNAVAILABLE = "AI_UNAVAILABLE"
    HTTP_ERROR = "HTTP_ERROR"


def error_payload(
    code: str,
    message: str,
    details: list[dict[str, Any]] | None = None,
    request_id: str | None = None,
) -> dict[str, Any]:
    """Build the shared error envelope (additive `request_id` at top level)."""
    error: dict[str, Any] = {"code": code, "message": message}
    if details:
        error["details"] = details
    payload: dict[str, Any] = {"error": error}
    if request_id:
        payload["request_id"] = request_id
    return payload


class ApiError(Exception):
    """Error rendered via the shared envelope with a safe message."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: list[dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or []

    def to_dict(self, request_id: str | None = None) -> dict[str, Any]:
        return error_payload(self.code, self.message, self.details, request_id)


class RateLimitError(Exception):
    """Raised when a client exceeds an allowed request rate."""

    def __init__(self, message: str = "Too many requests.", retry_after: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.retry_after = retry_after
