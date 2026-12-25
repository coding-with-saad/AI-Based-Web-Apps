"""Helpers for bounded, backend-neutral search.

MongoDB performs substring search with a case-insensitive regular expression
on the owner-scoped query. Firestore has no native substring operator, so
repositories store a bounded list of lowercase whole-word tokens in a
``search_tokens`` array field and query it with ``array_contains``. That keeps
searches bounded by the query (never loading every owner record into Python)
at the cost of requiring tokens to be written when a record is created or
updated; legacy records without tokens are not matched by Firestore search.
Firestore search therefore matches whole words (case-insensitive) rather than
arbitrary substrings.
"""

from __future__ import annotations

import re
from typing import Any

_TOKEN_RE = re.compile(r"[a-z0-9]+")
_MAX_TOKEN_LENGTH = 40
_MAX_QUERY_TOKENS = 8


def _words(*values: Any) -> list[str]:
    words: list[str] = []
    for value in values:
        if value is None:
            continue
        if isinstance(value, (list, tuple)):
            words.extend(_words(*value))
            continue
        words.extend(_TOKEN_RE.findall(str(value).lower()))
    return words


def search_tokens(*values: Any) -> list[str]:
    """Return sorted unique lowercase word tokens for Firestore queries."""
    tokens: set[str] = set()
    for word in _words(*values):
        token = word[:_MAX_TOKEN_LENGTH]
        if token:
            tokens.add(token)
    return sorted(tokens)


def query_tokens(search: str | None) -> list[str]:
    """Return the bounded list of word tokens for a user search string."""
    if not search:
        return []
    tokens: list[str] = []
    for word in _words(search):
        token = word[:_MAX_TOKEN_LENGTH]
        if token and token not in tokens:
            tokens.append(token)
        if len(tokens) >= _MAX_QUERY_TOKENS:
            break
    if not tokens and search and search.strip():
        # Non-empty search made only of punctuation/non-word characters can
        # never match a stored token. Use an impossible token instead of an
        # empty filter list so Firestore returns no matches, not every record.
        return [""]
    return tokens


def escape_regex(search: str) -> str:
    return re.escape(search.strip())
