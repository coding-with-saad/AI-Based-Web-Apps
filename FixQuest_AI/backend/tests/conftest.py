"""Test configuration: force a safe, isolated environment before app import."""

import os

# Force (not setdefault) so a local .env can never point tests at production.
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = "test-only-secret-key-0123456789abcdef"
os.environ["MONGODB_URI"] = ""
os.environ["DATABASE_NAME"] = "fixquest_ai_test"
os.environ["AI_MODEL"] = "test-model"
os.environ["AI_PROVIDER"] = "test-provider"
os.environ["AI_API_KEY"] = ""
os.environ["FRONTEND_URL"] = "http://localhost:5173"
os.environ["LOG_LEVEL"] = "WARNING"
# Never let a developer .env enable Firebase for the legacy test suite.
os.environ["AUTH_MODE"] = "legacy"
os.environ["FIREBASE_PROJECT_ID"] = ""
os.environ["FIREBASE_CREDENTIALS_JSON"] = ""
os.environ["FIREBASE_CREDENTIALS_PATH"] = ""
os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = ""
os.environ["FIREBASE_AUTH_EMULATOR_HOST"] = ""
# The Phase 1/API-contract suite exercises the legacy MongoDB backend. Firestore
# repositories have their own dedicated suite with an in-memory fake backend.
os.environ["DATA_BACKEND"] = "mongodb"
os.environ["FIRESTORE_EMULATOR_HOST"] = ""
# The shared suite makes hundreds of auth calls from one test client address.
# Rate limiting has dedicated isolated tests with their own app instance.
os.environ["RATE_LIMIT_ENABLED"] = "false"
