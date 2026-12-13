"""ObjectId utility tests."""

import pytest
from bson import ObjectId

from app.core.ids import is_valid_object_id, object_id_to_str, parse_object_id

VALID = "64f100000000000000000001"


def test_parse_valid_string() -> None:
    oid = parse_object_id(VALID)
    assert isinstance(oid, ObjectId)
    assert str(oid) == VALID


def test_parse_accepts_object_id() -> None:
    oid = ObjectId()
    assert parse_object_id(oid) is oid


@pytest.mark.parametrize("value", ["", "not-an-id", "123", "z" * 24, None, 123])
def test_parse_invalid_raises(value: object) -> None:
    with pytest.raises(ValueError):
        parse_object_id(value)  # type: ignore[arg-type]


def test_is_valid_object_id() -> None:
    assert is_valid_object_id(VALID)
    assert is_valid_object_id(ObjectId())
    assert not is_valid_object_id("nope")
    assert not is_valid_object_id(None)


def test_object_id_to_str_roundtrip() -> None:
    oid = ObjectId()
    assert object_id_to_str(oid) == str(oid)
    assert object_id_to_str(str(oid)) == str(oid)
