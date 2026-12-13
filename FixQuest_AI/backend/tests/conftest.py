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
