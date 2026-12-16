"""In-memory DocumentBackend for Firestore repository tests (no emulator)."""

from __future__ import annotations

import threading
from typing import Any, Callable, Iterable, TypeVar

from app.db.firestore_backend import DocumentBackend, Filter, Order

T = TypeVar("T")


def _matches(document: dict[str, Any], field: str, op: str, value: Any) -> bool:
    current = document.get(field)
    if op == "==":
        return current == value
    if op == "in":
        return current in value
    if op == "array_contains":
        return isinstance(current, list) and value in current
    if current is None:
        return False
    if op == "<":
        return current < value
    if op == "<=":
        return current <= value
    if op == ">":
        return current > value
    if op == ">=":
        return current >= value
    raise AssertionError(f"Unsupported fake filter op {op!r}")


class FakeFirestoreBackend(DocumentBackend):
    def __init__(self) -> None:
        self._data: dict[str, dict[str, dict[str, Any]]] = {}
        self._lock = threading.RLock()

    # -- helpers ---------------------------------------------------------
    def _collection_paths(self, name: str, *, group: bool) -> list[str]:
        if group:
            return [path for path in self._data if path.split("/")[-1] == name]
        return [name] if name in self._data else []

    def _iter_documents(
        self, name: str, *, group: bool, filters: Iterable[Filter]
    ) -> list[dict[str, Any]]:
        results: list[dict[str, Any]] = []
        for path in self._collection_paths(name, group=group):
            for doc_id, document in self._data[path].items():
                if all(_matches(document, f, op, v) for f, op, v in filters):
                    results.append({**document, "_id": doc_id})
        return results

    # -- reads -----------------------------------------------------------
    def get(self, collection: str, doc_id: str, *, group: bool = False) -> dict[str, Any] | None:
        with self._lock:
            if group:
                for path in self._collection_paths(collection, group=True):
                    if doc_id in self._data[path]:
                        return {**self._data[path][doc_id], "_id": doc_id}
                return None
            document = self._data.get(collection, {}).get(doc_id)
            return {**document, "_id": doc_id} if document is not None else None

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
        with self._lock:
            results = self._iter_documents(
                collection, group=group, filters=list(filters)
            )
            for item in reversed(list(order)):
                results.sort(
                    key=lambda doc: (doc.get(item.field) is None, doc.get(item.field)),
                    reverse=item.descending,
                )
            if offset:
                results = results[offset:]
            if limit is not None:
                results = results[:limit]
            return results

    def count(
        self,
        collection: str,
        *,
        filters: Iterable[Filter] = (),
        group: bool = False,
    ) -> int:
        with self._lock:
            return len(self._iter_documents(collection, group=group, filters=list(filters)))

    # -- writes ----------------------------------------------------------
    def set(
        self,
        collection: str,
        doc_id: str,
        data: dict[str, Any],
        *,
        merge: bool = False,
    ) -> dict[str, Any]:
        with self._lock:
            bucket = self._data.setdefault(collection, {})
            if merge and doc_id in bucket:
                bucket[doc_id].update(data)
            else:
                bucket[doc_id] = dict(data)
            return {**bucket[doc_id], "_id": doc_id}

    def update(self, collection: str, doc_id: str, data: dict[str, Any]) -> None:
        with self._lock:
            bucket = self._data.get(collection, {})
            if doc_id not in bucket:
                raise KeyError(f"document {collection}/{doc_id} does not exist")
            bucket[doc_id].update(data)

    def delete(self, collection: str, doc_id: str) -> None:
        with self._lock:
            self._data.get(collection, {}).pop(doc_id, None)

    # -- transactions ----------------------------------------------------
    def run_transaction(self, work: Callable[[DocumentBackend], T]) -> T:
        # Serialising the whole callback gives the same "no interleaving"
        # guarantee the real Firestore transaction provides for our read/write
        # sets, including the conversation retention count/delete/create.
        with self._lock:
            return work(self)

    # -- test helpers ----------------------------------------------------
    def documents(self, collection: str) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(doc) for doc in self._data.get(collection, {}).values()]
