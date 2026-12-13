"""Safe JSON logging tests."""

import json
import logging

from app.core.logging import JsonFormatter


def _record(**extras) -> logging.LogRecord:
    record = logging.LogRecord(
        name="fixquest.test",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="hello",
        args=(),
        exc_info=None,
    )
    for key, value in extras.items():
        setattr(record, key, value)
    return record


def test_formatter_emits_valid_json_with_safe_fields() -> None:
    output = JsonFormatter().format(
        _record(request_id="rid-1", method="GET", path="/api/v1/health", status_code=200, duration_ms=1.5)
    )
    data = json.loads(output)
    assert data["message"] == "hello"
    assert data["level"] == "INFO"
    assert data["request_id"] == "rid-1"
    assert data["method"] == "GET"
    assert data["path"] == "/api/v1/health"
    assert data["status_code"] == 200


def test_formatter_ignores_secret_extras() -> None:
    output = JsonFormatter().format(
        _record(password="hunter2", access_token="tok-abc", api_key="key-xyz", secret="s3cr3t")
    )
    for secret in ("hunter2", "tok-abc", "key-xyz", "s3cr3t"):
        assert secret not in output


def test_formatter_does_not_emit_tracebacks() -> None:
    try:
        raise ValueError("very secret failure")
    except ValueError:
        import sys

        record = logging.LogRecord(
            name="fixquest.test",
            level=logging.ERROR,
            pathname=__file__,
            lineno=1,
            msg="failed",
            args=(),
            exc_info=sys.exc_info(),
        )
    output = JsonFormatter().format(record)
    assert "Traceback" not in output
    assert "very secret failure" not in output
