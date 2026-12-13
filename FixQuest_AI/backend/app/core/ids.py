"""ObjectId parsing and serialization utilities."""

from bson import ObjectId
from bson.errors import InvalidId


def parse_object_id(value: str | ObjectId) -> ObjectId:
    """Return an ObjectId from a string/ObjectId, or raise ValueError."""
    if isinstance(value, ObjectId):
        return value
    if not isinstance(value, str):
        raise ValueError("ObjectId must be a string")
    try:
        return ObjectId(value)
    except (InvalidId, TypeError) as exc:
        raise ValueError(f"Invalid ObjectId: {value!r}") from exc


def is_valid_object_id(value: object) -> bool:
    """Return True if value is a valid ObjectId or 24-hex string."""
    if isinstance(value, ObjectId):
        return True
    return isinstance(value, str) and ObjectId.is_valid(value)


def object_id_to_str(value: str | ObjectId) -> str:
    """Serialize an ObjectId (or valid string) to its 24-hex string form."""
    return str(parse_object_id(value))
