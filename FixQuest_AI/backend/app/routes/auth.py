"""Authentication and profile routes (legacy + Firebase dual mode)."""

from typing import Any

from fastapi import APIRouter, Depends, Response

from app.core.config import Settings, get_settings
from app.core.deps import (
    get_auth_identity_repository,
    get_current_user,
    get_user_repository,
)
from app.core.errors import ApiError, ErrorCode
from app.core.firebase import (
    FirebaseAuthService,
    FirebaseServiceError,
    get_firebase_auth_service,
)
from app.core.security import create_access_token
from app.repositories.auth_identities import AuthIdentityRepository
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
    create_firebase_custom_token,
    ensure_firebase_identity,
    register_firebase_user,
    register_user,
    serialize_user,
    update_profile,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _firebase_required(settings: Settings) -> None:
    if not settings.firebase_configured:
        raise ApiError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "Firebase Authentication is not configured on the server.",
            status_code=503,
        )


@router.post("/register", response_model=UserResponse, status_code=201)
def register(
    payload: RegisterRequest,
    repo: UserRepository = Depends(get_user_repository),
    identity_repo: AuthIdentityRepository = Depends(get_auth_identity_repository),
    firebase: FirebaseAuthService = Depends(get_firebase_auth_service),
    settings: Settings = Depends(get_settings),
) -> UserResponse:
    mode = settings.auth_mode.strip().lower()

    if mode == "legacy":
        user = register_user(
            repo,
            email=str(payload.email),
            password=payload.password,
            full_name=payload.full_name,
        )
        return serialize_user(user)

    _firebase_required(settings)
    user = register_firebase_user(
        repo,
        identity_repo,
        firebase,
        email=str(payload.email),
        password=payload.password,
        full_name=payload.full_name,
        # Dual mode keeps the legacy Argon2 login working during transition.
        store_legacy_hash=mode == "dual",
    )
    return serialize_user(user)


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    repo: UserRepository = Depends(get_user_repository),
    identity_repo: AuthIdentityRepository = Depends(get_auth_identity_repository),
    firebase: FirebaseAuthService = Depends(get_firebase_auth_service),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    mode = settings.auth_mode.strip().lower()

    if mode == "firebase":
        # Firebase owns password verification. The client signs in with the
        # Firebase SDK and sends the resulting ID token to this API.
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            "Sign in with the Firebase client; password login is disabled.",
            status_code=400,
        )

    user = authenticate(repo, email=str(payload.email), password=payload.password)
    token, expires_in = create_access_token(str(user["_id"]), user.get("role", "user"))
    custom_token: str | None = None

    if (
        mode == "dual"
        and settings.firebase_configured
        and settings.firebase_enable_legacy_linking
    ):
        uid = ensure_firebase_identity(
            identity_repo,
            firebase,
            user,
            password=payload.password,
        )
        if uid:
            custom_token = create_firebase_custom_token(firebase, uid)

    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        firebase_custom_token=custom_token,
    )


@router.post("/logout", status_code=204)
def logout() -> Response:
    """Stateless logout endpoint.

    The authoritative sign-out happens in the Firebase client (and by dropping
    the short-lived in-memory ID token). This route exists so clients have a
    single, explicit session-termination call and returns no body.
    """
    return Response(status_code=204)


@router.get("/me", response_model=UserResponse)
def read_me(user: dict[str, Any] = Depends(get_current_user)) -> UserResponse:
    return serialize_user(user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: ProfileUpdateRequest,
    user: dict[str, Any] = Depends(get_current_user),
    repo: UserRepository = Depends(get_user_repository),
    identity_repo: AuthIdentityRepository = Depends(get_auth_identity_repository),
    firebase: FirebaseAuthService = Depends(get_firebase_auth_service),
    settings: Settings = Depends(get_settings),
) -> UserResponse:
    mode = settings.auth_mode.strip().lower()

    if mode == "firebase" and payload.new_password is not None:
        raise ApiError(
            ErrorCode.VALIDATION_ERROR,
            "Change your password in the Firebase account flow.",
            status_code=400,
        )

    updated = update_profile(
        repo,
        user,
        full_name=payload.full_name,
        current_password=payload.current_password,
        new_password=payload.new_password,
    )

    # Keep Firebase credentials aligned when a dual-mode user rotates the
    # password through the legacy-compatible endpoint.
    if payload.new_password is not None and mode == "dual":
        identity = identity_repo.get_by_user_id(user["_id"])
        if identity is not None:
            try:
                firebase.update_user(
                    str(identity["_id"]), password=payload.new_password
                )
            except FirebaseServiceError:
                # The local hash is already rotated. Do not fail the request;
                # the user can reset the Firebase password through email.
                pass

    return serialize_user(updated)
