"""UTC datetime utility tests."""

from datetime import datetime, timedelta, timezone

from app.core.time import ensure_utc, to_iso_utc, utcnow


def test_utcnow_is_aware_utc() -> None:
    now = utcnow()
    assert now.tzinfo is timezone.utc


def test_ensure_utc_naive_becomes_utc() -> None:
    naive = datetime(2026, 1, 1, 12, 0, 0)
    assert ensure_utc(naive).tzinfo is timezone.utc


def test_ensure_utc_converts_offset() -> None:
    plus_two = timezone(timedelta(hours=2))
    value = datetime(2026, 1, 1, 12, 0, 0, tzinfo=plus_two)
    converted = ensure_utc(value)
    assert converted.hour == 10
    assert converted.tzinfo is timezone.utc


def test_to_iso_utc_uses_z_suffix() -> None:
    value = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)
    assert to_iso_utc(value) == "2026-01-01T12:00:00Z"
