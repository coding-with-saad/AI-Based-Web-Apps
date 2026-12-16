"""Provision a clearly labeled demo account (Firebase Auth + MongoDB profile).

Demo accounts are ordinary end users with ``is_demo=true``. The server rejects
admin access for them even if their stored role is tampered with, and this
script always creates/keeps ``role="user"``.

Credentials come from the environment and are never printed or committed:

    DEMO_ACCOUNT_EMAIL
    DEMO_ACCOUNT_PASSWORD
    DEMO_ACCOUNT_FULL_NAME   (optional)

Usage (from `backend/`, with Firebase configured):

    python scripts/seed_demo_account.py --yes

The `--yes` flag is a deliberate confirmation because this writes to Firebase
Auth and the configured database.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Allow `python scripts/seed_demo_account.py` from the backend directory.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.core.firebase import get_firebase_auth_service
from app.db.client import get_database
from app.repositories.auth_identities import AuthIdentityRepository
from app.repositories.users import UserRepository
from app.services.auth_service import register_firebase_user


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if "--yes" not in args:
        print(
            "Refusing to write a demo account without confirmation.\n"
            "Re-run with: python scripts/seed_demo_account.py --yes"
        )
        return 1

    settings = get_settings()
    if settings.auth_mode.strip().lower() == "legacy":
        print("AUTH_MODE must be dual or firebase to create a Firebase demo account.")
        return 1
    if not settings.firebase_configured:
        print("Firebase is not configured. Set FIREBASE_PROJECT_ID and credentials.")
        return 1

    email = os.environ.get("DEMO_ACCOUNT_EMAIL", "").strip()
    password = os.environ.get("DEMO_ACCOUNT_PASSWORD", "")
    full_name = os.environ.get("DEMO_ACCOUNT_FULL_NAME", "Demo User").strip()

    if not email or not password:
        print("Set DEMO_ACCOUNT_EMAIL and DEMO_ACCOUNT_PASSWORD in the environment.")
        return 1
    if len(password) < 8:
        print("DEMO_ACCOUNT_PASSWORD must be at least 8 characters.")
        return 1

    database = get_database()
    print(f"Target database: {database.name}")

    user = register_firebase_user(
        UserRepository(database),
        AuthIdentityRepository(database),
        get_firebase_auth_service(),
        email=email,
        password=password,
        full_name=full_name,
        store_legacy_hash=settings.auth_mode.strip().lower() == "dual",
        is_demo=True,
    )
    print(
        f"Demo account ready: {user['email']} "
        "(is_demo=true, role=user, administrator access denied)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
