"""Password hashing (Argon2id) and JWT access-token helpers."""

from __future__ import annotations

from datetime import timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import get_settings
from app.core.time import utcnow

# PasswordHasher defaults to Argon2id (Type.ID).
_hasher = PasswordHasher()

TOKEN_TYPE_ACCESS = "access"


class TokenError(Exception):
    """Raised when a JWT is missing required claims, invalid, or expired."""


def normalize_email(email: str) -> str:
    """Normalize an email for storage/lookup (trim + lowercase)."""
    return email.strip().lower()


def hash_password(password: str) -> str:
    """Hash a plaintext password with Argon2id."""
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    """Verify a password against its Argon2id hash. Never raises on bad input."""
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def create_access_token(user_id: str, role: str) -> tuple[str, int]:
    """Create a signed access token. Returns (token, expires_in_seconds)."""
    settings = get_settings()
    expires_in = settings.access_token_expire_minutes * 60
    now = utcnow()
    payload = {
        "sub": str(user_id),
        "role": role,
        "type": TOKEN_TYPE_ACCESS,
        "iat": now,
        "exp": now + timedelta(seconds=expires_in),
    }
    token = jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)
    return token, expires_in


def decode_access_token(token: str) -> dict:
    """Decode and validate an access token, raising TokenError on failure."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "iat", "sub", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise TokenError("Token expired") from exc
    except jwt.InvalidTokenError as exc:
        raise TokenError("Invalid token") from exc

    if payload.get("type") != TOKEN_TYPE_ACCESS:
        raise TokenError("Invalid token type")
    if not payload.get("sub"):
        raise TokenError("Missing subject")
    return payload
