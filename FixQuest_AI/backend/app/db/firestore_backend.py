"""Native Firebase Firestore data-access backend.

The rest of the application talks to a small, typed document-database protocol
instead of PyMongo or the raw ``google.cloud.firestore`` client. Two
implementations exist:

- :class:`GoogleFirestoreBackend` — the production adapter used by the Firebase
  Admin SDK (it bypasses Firestore Security Rules, so authorization is enforced
  in FastAPI).
- ``FakeFirestoreBackend`` in ``tests/fakes/firestore.py`` — an in-memory,
  transaction-serialising implementation for automated tests without a real
  Firebase project or the emulator.

Documents are plain ``dict`` values. The adapter injects the document id as
``_id`` so callers can keep using the existing serialization helpers.
"""

from __future__ import annotations

import logging
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Callable, Iterable, Protocol, TypeVar

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Firestore comparison operators we expose. Anything more complex (substring
# search, exists/not-exists, not-equal) is intentionally handled in Python by
# the repositories so we never pretend Firestore supports Mongo operators.
Filter = tuple[str, str, Any]

_SUPPORTED_OPS = frozenset({"==", "in", "array_contains", "<", "<=", ">", ">="})


@dataclass(frozen=True)
class Order:
    field: str
    descending: bool = False


class DocumentBackend(Protocol):
    """Minimal document-database surface used by the Firestore repositories."""

    def get(self, collection: str, doc_id: str, *, group: bool = False) -> dict[str, Any] | None: ...

    def set(
        self,
        collection: str,
        doc_id: str,
        data: dict[str, Any],
        *,
        merge: bool = False,
    ) -> dict[str, Any]: ...

    def update(self, collection: str, doc_id: str, data: dict[str, Any]) -> None: ...

    def delete(self, collection: str, doc_id: str) -> None: ...

    def query(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        order: Iterable[Order] = (),
        offset: int = 0,
        limit: int | None = None,
        group: bool = False,
    ) -> list[dict[str, Any]]: ...

    def count(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        group: bool = False,
    ) -> int: ...

    def run_transaction(self, work: Callable[["DocumentBackend"], T]) -> T: ...


class FirestoreConfigError(RuntimeError):
    """Raised when Firestore is selected but cannot be initialized."""


class GoogleFirestoreBackend:
    """Firestore adapter built on the Firebase Admin SDK app from Phase 1."""

    def __init__(self, client: Any) -> None:
        self._client = client

    # -- reads -----------------------------------------------------------
    def get(self, collection: str, doc_id: str, *, group: bool = False) -> dict[str, Any] | None:
        ref = self._document(collection, doc_id, group=group)
        snapshot = ref.get()
        if not snapshot.exists:
            return None
        return {**(snapshot.to_dict() or {}), "_id": snapshot.id}

    def query(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        order: Iterable[Order] = (),
        offset: int = 0,
        limit: int | None = None,
        group: bool = False,
    ) -> list[dict[str, Any]]:
        return self._query(
            self._collection(collection, group=group),
            filters=filters,
            order=order,
            offset=offset,
            limit=limit,
        )

    def count(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        group: bool = False,
    ) -> int:
        # Firestore's count aggregation bills one document read per 1000
        # entries instead of streaming every document to the client.
        query = self._build_query(
            self._collection(collection, group=group), filters=filters
        )
        try:
            result = query.count(alias="total").get()
            return int(result[0][0].value)
        except (AttributeError, TypeError):
            # Older SDKs without aggregation support.
            return len(query.stream())

    # -- writes ----------------------------------------------------------
    def set(
        self,
        collection: str,
        doc_id: str,
        data: dict[str, Any],
        *,
        merge: bool = False,
    ) -> dict[str, Any]:
        self._document(collection, doc_id).set(data, merge=merge)
        return {**data, "_id": doc_id}

    def update(self, collection: str, doc_id: str, data: dict[str, Any]) -> None:
        self._document(collection, doc_id).update(data)

    def delete(self, collection: str, doc_id: str) -> None:
        self._document(collection, doc_id).delete()

    # -- transactions ----------------------------------------------------
    def run_transaction(self, work: Callable[[DocumentBackend], T]) -> T:
        from google.cloud import firestore

        transaction = self._client.transaction()

        @firestore.transactional
        def _run(tx: Any) -> T:
            return work(_TransactionalFirestore(self._client, tx))

        return _run(transaction)

    # -- helpers ---------------------------------------------------------
    def _collection(self, collection: str, *, group: bool) -> Any:
        if group:
            return self._client.collection_group(collection)
        return self._client.collection(collection)

    def _document(self, collection: str, doc_id: str, *, group: bool = False) -> Any:
        # Writes never target a collection group; groups are read-only queries.
        if group:
            raise FirestoreConfigError("Collection groups are read-only.")
        return self._client.collection(collection).document(doc_id)

    def _build_query(
        self,
        collection_ref: Any,
        *,
        filters: Iterable[Filter] = (),
        order: Iterable[Order] = (),
        offset: int = 0,
        limit: int | None = None,
    ) -> Any:
        from google.cloud import firestore

        query = collection_ref
        for field, op, value in filters:
            if op not in _SUPPORTED_OPS:
                raise FirestoreConfigError(
                    f"Unsupported Firestore filter operator {op!r}; "
                    "this operator has no native equivalent."
                )
            query = query.where(field, op, value)
        for item in order:
            direction = (
                firestore.Query.DESCENDING
                if item.descending
                else firestore.Query.ASCENDING
            )
            query = query.order_by(item.field, direction=direction)
        if offset:
            query = query.offset(offset)
        if limit is not None:
            query = query.limit(limit)
        return query

    def _query(
        self,
        collection_ref: Any,
        *,
        filters: Iterable[Filter] = (),
        order: Iterable[Order] = (),
        offset: int = 0,
        limit: int | None = None,
        transaction: Any | None = None,
    ) -> list[dict[str, Any]]:
        query = self._build_query(
            collection_ref,
            filters=filters,
            order=order,
            offset=offset,
            limit=limit,
        )
        docs = query.stream(transaction=transaction) if transaction else query.stream()
        return [{**(snapshot.to_dict() or {}), "_id": snapshot.id} for snapshot in docs]


class _TransactionalFirestore(GoogleFirestoreBackend):
    """Adapter bound to a Firestore transaction (reads-before-writes)."""

    def __init__(self, client: Any, transaction: Any) -> None:
        super().__init__(client)
        self._transaction = transaction

    def get(self, collection: str, doc_id: str, *, group: bool = False) -> dict[str, Any] | None:
        if group:
            raise FirestoreConfigError("Collection groups cannot be read in a write transaction.")
        snapshot = self._client.collection(collection).document(doc_id).get(
            transaction=self._transaction
        )
        if not snapshot.exists:
            return None
        return {**(snapshot.to_dict() or {}), "_id": snapshot.id}

    def query(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        order: Iterable[Order] = (),
        offset: int = 0,
        limit: int | None = None,
        group: bool = False,
    ) -> list[dict[str, Any]]:
        return self._query(
            self._collection(collection, group=group),
            filters=filters,
            order=order,
            offset=offset,
            limit=limit,
            transaction=self._transaction,
        )

    def count(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        group: bool = False,
    ) -> int:
        return len(self.query(collection, filters=filters, group=group))

    def set(
        self,
        collection: str,
        doc_id: str,
        data: dict[str, Any],
        *,
        merge: bool = False,
    ) -> dict[str, Any]:
        self._transaction.set(
            self._client.collection(collection).document(doc_id), data, merge=merge
        )
        return {**data, "_id": doc_id}

    def update(self, collection: str, doc_id: str, data: dict[str, Any]) -> None:
        self._transaction.update(
            self._client.collection(collection).document(doc_id), data
        )

    def delete(self, collection: str, doc_id: str) -> None:
        self._transaction.delete(
            self._client.collection(collection).document(doc_id)
        )

    def run_transaction(self, work: Callable[[DocumentBackend], T]) -> T:
        # Nested transactions are not supported by Firestore; run inline.
        return work(self)


@contextmanager
def firestore_emulator_env(host: str) -> Any:
    """Expose the emulator host for the google client (test/dev convenience)."""
    import os

    previous = os.environ.get("FIRESTORE_EMULATOR_HOST")
    os.environ["FIRESTORE_EMULATOR_HOST"] = host
    try:
        yield
    finally:
        if previous is None:
            os.environ.pop("FIRESTORE_EMULATOR_HOST", None)
        else:
            os.environ["FIRESTORE_EMULATOR_HOST"] = previous
