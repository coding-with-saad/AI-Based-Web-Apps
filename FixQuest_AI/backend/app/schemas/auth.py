"""Authentication request/response schemas."""

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.common import UTCDateTime


def _validate_password_strength(value: str) -> str:
    if len(value) < 8 or len(value) > 128:
        raise ValueError("Password must be 8 to 128 characters long.")
    if not value.strip():
        raise ValueError("Password cannot be blank.")
    if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
        raise ValueError("Password must contain at least one letter and one digit.")
    return value


class RegisterRequest(BaseModel):
    # `extra="forbid"` prevents clients from injecting fields like `role`.
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=120)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return _validate_password_strength(value)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Full name cannot be blank.")
        return cleaned


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    # Additive: lets the frontend establish a Firebase session after a
    # successful legacy (Argon2) login during the dual-auth transition.
    firebase_custom_token: str | None = None


class UserResponse(BaseModel):
    """Public user representation. Never includes password hashes."""

    id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    is_demo: bool = False
    created_at: UTCDateTime
    updated_at: UTCDateTime


class ProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    current_password: str | None = Field(default=None, max_length=128)
    new_password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str | None) -> str | None:
        if value is None:
            return value
        return _validate_password_strength(value)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return value
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Full name cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def require_change_and_current_password(self) -> "ProfileUpdateRequest":
        if self.full_name is None and self.new_password is None:
            raise ValueError("Provide full_name or new_password.")
        if self.new_password is not None and not self.current_password:
            raise ValueError("current_password is required to change password.")
        return self
