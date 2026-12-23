"""Firebase Admin SDK initialization and safe wrappers.

This module is deliberately lazy: importing the application must not require
Firebase credentials, and legacy/JWT tests must continue to run without a
Firebase project. The Admin SDK is initialized only when an operation needs it.

Never log credentials, service-account JSON, ID tokens, or custom tokens.
"""

from __future__ import annotations

import json
import logging
import os
from functools import lru_cache
from typing import Any

import firebase_admin
from firebase_admin import auth as firebase_auth
from firebase_admin import credentials
from firebase_admin.exceptions import FirebaseError

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class FirebaseConfigError(RuntimeError):
    """Firebase is not configured or its configuration is invalid."""


class FirebaseTokenError(RuntimeError):
    """The supplied ID token is invalid, expired, or revoked."""


class FirebaseUserConflictError(RuntimeError):
    """A Firebase Auth user already exists for this email."""


class FirebaseServiceError(RuntimeError):
    """Firebase Auth is temporarily unavailable or returned an unexpected error."""


class FirebaseAuthService:
    """Small, testable wrapper around the Firebase Admin Auth SDK."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._app: firebase_admin.App | None = None

    @property
    def app(self) -> firebase_admin.App:
        if self._app is None:
            self._app = self._initialize()
        return self._app

    @property
    def is_configured(self) -> bool:
        return self._settings.firebase_configured

    def _initialize(self) -> firebase_admin.App:
        settings = self._settings
        project_id = settings.firebase_project_id.strip()
        if not project_id:
            raise FirebaseConfigError("FIREBASE_PROJECT_ID is not configured.")

        emulator_host = settings.firebase_auth_emulator_host.strip()
        firestore_emulator = settings.firestore_emulator_host.strip()
        if emulator_host:
            os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = emulator_host
        if firestore_emulator:
            os.environ["FIRESTORE_EMULATOR_HOST"] = firestore_emulator

        options = {"projectId": project_id}

        try:
            # Only the Auth emulator can replace Auth credentials. A Firestore
            # emulator alone must still use real credentials for Firebase Auth;
            # otherwise Auth admin operations would silently run unauthenticated.
            if emulator_host:
                # The Auth emulator does not require real service-account keys.
                return firebase_admin.initialize_app(options=options)

            if settings.firebase_credentials_json.strip():
                try:
                    service_account = json.loads(settings.firebase_credentials_json)
                except json.JSONDecodeError as exc:
                    raise FirebaseConfigError(
                        "FIREBASE_CREDENTIALS_JSON is not valid JSON."
                    ) from exc
                cred = credentials.Certificate(service_account)
                return firebase_admin.initialize_app(cred, options)

            if settings.firebase_credentials_path.strip():
                cred = credentials.Certificate(settings.firebase_credentials_path.strip())
                return firebase_admin.initialize_app(cred, options)

            if settings.google_application_credentials.strip():
                cred = credentials.Certificate(
                    settings.google_application_credentials.strip()
                )
                return firebase_admin.initialize_app(cred, options)

            raise FirebaseConfigError(
                "Firebase credentials are not configured; set "
                "FIREBASE_CREDENTIALS_JSON, FIREBASE_CREDENTIALS_PATH, "
                "GOOGLE_APPLICATION_CREDENTIALS, or FIREBASE_AUTH_EMULATOR_HOST "
                "(the Firestore emulator alone does not replace Auth credentials)."
            )
        except FirebaseConfigError:
            raise
        except ValueError:
            # A process may create the app more than once (for example in tests).
            try:
                return firebase_admin.get_app()
            except ValueError as exc:
                raise FirebaseConfigError(
                    "Firebase Admin SDK could not be initialized."
                ) from exc
        except Exception as exc:  # noqa: BLE001 - convert to safe domain error
            raise FirebaseConfigError(
                "Firebase Admin SDK could not be initialized."
            ) from exc

    def verify_id_token(self, token: str) -> dict[str, Any]:
        """Verify a Firebase ID token and return its claims."""
        if not token:
            raise FirebaseTokenError("Missing ID token.")
        try:
            claims = firebase_auth.verify_id_token(
                token,
                check_revoked=bool(self._settings.firebase_check_revoked),
                app=self.app,
            )
        except (
            firebase_auth.InvalidIdTokenError,
            firebase_auth.ExpiredIdTokenError,
            firebase_auth.RevokedIdTokenError,
        ) as exc:
            raise FirebaseTokenError("Invalid or expired ID token.") from exc
        except FirebaseError as exc:
            # Certificate fetches and other backend failures are not "bad tokens".
            raise FirebaseServiceError("Firebase token verification failed.") from exc
        except Exception as exc:  # noqa: BLE001
            raise FirebaseServiceError("Firebase token verification failed.") from exc

        if not claims.get("uid") and not claims.get("sub"):
            raise FirebaseTokenError("ID token has no subject.")
        return claims

    def create_user(
        self,
        *,
        email: str,
        password: str,
        display_name: str | None = None,
    ) -> firebase_auth.UserRecord:
        try:
            return firebase_auth.create_user(
                email=email,
                password=password,
                display_name=display_name,
                app=self.app,
            )
        except firebase_auth.EmailAlreadyExistsError as exc:
            raise FirebaseUserConflictError("Firebase user already exists.") from exc
        except FirebaseError as exc:
            raise FirebaseServiceError("Firebase user creation failed.") from exc

    def get_user_by_email(self, email: str) -> firebase_auth.UserRecord | None:
        try:
            return firebase_auth.get_user_by_email(email, app=self.app)
        except firebase_auth.UserNotFoundError:
            return None
        except FirebaseError as exc:
            raise FirebaseServiceError("Firebase user lookup failed.") from exc

    def update_user(self, uid: str, **fields: Any) -> firebase_auth.UserRecord:
        try:
            return firebase_auth.update_user(uid, app=self.app, **fields)
        except firebase_auth.UserNotFoundError as exc:
            raise FirebaseServiceError("Firebase user not found.") from exc
        except FirebaseError as exc:
            raise FirebaseServiceError("Firebase user update failed.") from exc

    def delete_user(self, uid: str) -> None:
        try:
            firebase_auth.delete_user(uid, app=self.app)
        except firebase_auth.UserNotFoundError:
            return
        except FirebaseError as exc:
            raise FirebaseServiceError("Firebase user deletion failed.") from exc

    def create_custom_token(self, uid: str) -> str:
        try:
            token = firebase_auth.create_custom_token(uid, app=self.app)
        except FirebaseError as exc:
            raise FirebaseServiceError("Firebase custom token creation failed.") from exc
        if isinstance(token, bytes):
            return token.decode("utf-8")
        return str(token)

    def set_disabled(self, uid: str, disabled: bool) -> None:
        self.update_user(uid, disabled=disabled)

    def revoke_refresh_tokens(self, uid: str) -> None:
        try:
            firebase_auth.revoke_refresh_tokens(uid, app=self.app)
        except FirebaseError as exc:
            raise FirebaseServiceError("Firebase token revocation failed.") from exc


@lru_cache
def get_firebase_auth_service() -> FirebaseAuthService:
    """Return the process-wide Firebase Auth wrapper (lazy initialization)."""
    return FirebaseAuthService(get_settings())


def reset_firebase_auth_service() -> None:
    """Clear the cached wrapper. Intended for tests and process restarts."""
    get_firebase_auth_service.cache_clear()


def initialize_firebase_if_configured() -> bool:
    """Best-effort startup initialization; readiness reports degraded on failure.

    Firebase Admin is initialized when Firebase Authentication is enabled or
    when Firestore is the data backend (Firestore needs the same Admin app and
    credentials). Legacy auth with the MongoDB backend never initializes it.
    """
    settings = get_settings()
    auth_mode = settings.auth_mode.strip().lower()
    if auth_mode == "legacy" and not settings.firestore_enabled:
        return False
    if not settings.firebase_configured:
        if auth_mode == "legacy":
            logger.warning(
                "DATA_BACKEND=firestore requires Firebase credentials; "
                "project/credential settings are incomplete"
            )
        else:
            logger.warning(
                "Firebase auth is enabled but credentials/project settings are incomplete"
            )
        return False
    try:
        get_firebase_auth_service().app
        if auth_mode == "legacy":
            logger.info("Firebase Admin SDK initialized for Firestore")
        else:
            logger.info("Firebase Admin SDK initialized")
        return True
    except FirebaseConfigError:
        logger.exception("Firebase Admin SDK configuration failed")
        return False


def close_firebase() -> None:
    """Delete the cached Firebase app on shutdown, if it was initialized."""
    service = get_firebase_auth_service()
    app = service._app  # noqa: SLF001 - deliberate lifecycle access
    if app is None:
        return
    try:
        firebase_admin.delete_app(app)
    except Exception:  # noqa: BLE001 - shutdown must never fail the app
        logger.exception("Firebase Admin SDK shutdown failed")
    finally:
        service._app = None  # noqa: SLF001
        reset_firebase_auth_service()
