"""AI subsystem error types.

Messages are intentionally generic: no provider response bodies, URLs, keys,
or user symptom text are included.
"""


class AIError(Exception):
    """Base class for AI subsystem failures."""


class MissingAIKeyError(AIError):
    """Raised when the AI provider is not configured (key/model missing)."""


class AIProviderError(AIError):
    """Raised when the provider is unreachable, times out, or returns HTTP/JSON errors."""


class AIOutputError(AIError):
    """Raised when provider output fails schema validation or contains unsafe advice."""
