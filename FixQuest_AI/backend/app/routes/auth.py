"""Authentication and profile routes."""

from typing import Any

from fastapi import APIRouter, Depends

from app.core.deps import get_current_user, get_user_repository
from app.core.security import create_access_token
from app.repositories.users import UserRepository
from app.schemas.auth import (
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import (
    authenticate,
    register_user,
    serialize_user,
    update_profile,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserResponse, status_code=201)
def register(
    payload: RegisterRequest,
    repo: UserRepository = Depends(get_user_repository),
) -> UserResponse:
    user = register_user(
        repo,
        email=str(payload.email),
        password=payload.password,
        full_name=payload.full_name,
    )
    return serialize_user(user)


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    repo: UserRepository = Depends(get_user_repository),
) -> TokenResponse:
    user = authenticate(repo, email=str(payload.email), password=payload.password)
    token, expires_in = create_access_token(str(user["_id"]), user.get("role", "user"))
    return TokenResponse(access_token=token, expires_in=expires_in)


@router.get("/me", response_model=UserResponse)
def read_me(user: dict[str, Any] = Depends(get_current_user)) -> UserResponse:
    return serialize_user(user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: ProfileUpdateRequest,
    user: dict[str, Any] = Depends(get_current_user),
    repo: UserRepository = Depends(get_user_repository),
) -> UserResponse:
    updated = update_profile(
        repo,
        user,
        full_name=payload.full_name,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return serialize_user(updated)
