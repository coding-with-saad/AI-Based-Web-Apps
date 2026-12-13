"""UTC datetime utilities.

Store timestamps in UTC; serialize as ISO 8601 with a trailing `Z`.
"""

from datetime import datetime, timezone


def utcnow() -> datetime:
    """Return the current timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def ensure_utc(value: datetime) -> datetime:
    """Normalize a datetime to timezone-aware UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def to_iso_utc(value: datetime) -> str:
    """Serialize a datetime as ISO 8601 UTC ending in `Z`."""
    return ensure_utc(value).isoformat().replace("+00:00", "Z")
