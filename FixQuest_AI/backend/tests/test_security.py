"""Password hashing and JWT helper tests."""

from datetime import timedelta

import jwt
import pytest

from app.core.config import get_settings
from app.core.security import (
    TokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    normalize_email,
    verify_password,
)
from app.core.time import utcnow


def test_hash_is_argon2id_and_not_plaintext() -> None:
    hashed = hash_password("ExamplePass123")
    assert hashed.startswith("$argon2id$")
    assert "ExamplePass123" not in hashed


def test_verify_password() -> None:
    hashed = hash_password("ExamplePass123")
    assert verify_password(hashed, "ExamplePass123") is True
    assert verify_password(hashed, "WrongPass123") is False


def test_verify_handles_malformed_hash() -> None:
    assert verify_password("not-a-hash", "anything") is False


def test_hashes_use_unique_salts() -> None:
    assert hash_password("ExamplePass123") != hash_password("ExamplePass123")


def test_normalize_email() -> None:
    assert normalize_email("  User@Example.COM ") == "user@example.com"


def test_access_token_roundtrip() -> None:
    token, expires_in = create_access_token("64f100000000000000000001", "user")
    assert expires_in == get_settings().access_token_expire_minutes * 60
    payload = decode_access_token(token)
    assert payload["sub"] == "64f100000000000000000001"
    assert payload["role"] == "user"
    assert payload["type"] == "access"


def test_expired_token_rejected() -> None:
    settings = get_settings()
    now = utcnow()
    token = jwt.encode(
        {
            "sub": "64f100000000000000000001",
            "role": "user",
            "type": "access",
            "iat": now - timedelta(minutes=5),
            "exp": now - timedelta(minutes=1),
        },
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )
    with pytest.raises(TokenError):
        decode_access_token(token)


def test_tampered_token_rejected() -> None:
    token, _ = create_access_token("64f100000000000000000001", "user")
    with pytest.raises(TokenError):
        decode_access_token(token + "x")


def test_wrong_token_type_rejected() -> None:
    settings = get_settings()
    now = utcnow()
    token = jwt.encode(
        {
            "sub": "64f100000000000000000001",
            "role": "user",
            "type": "refresh",
            "iat": now,
            "exp": now + timedelta(minutes=5),
        },
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )
    with pytest.raises(TokenError):
        decode_access_token(token)
