import os
from functools import lru_cache

from .base import Store
from .memory import MemoryStore


@lru_cache(maxsize=1)
def _memory_store() -> Store:
    # Built once: generate() costs ~77 ms, which must not be paid on every request.
    return MemoryStore()


@lru_cache(maxsize=1)
def _postgres_store(url: str) -> Store:
    from .postgres import PostgresStore, make_engine
    return PostgresStore(make_engine(url))


def get_store() -> Store:
    """FastAPI dependency. ALLOC8_STORE=memory|postgres (default memory). Tests override via
    app.dependency_overrides[get_store]."""
    kind = os.getenv("ALLOC8_STORE", "memory").strip().lower()
    if kind == "memory":
        return _memory_store()
    if kind == "postgres":
        url = os.getenv("DATABASE_URL")
        if not url:
            raise RuntimeError("ALLOC8_STORE=postgres requires DATABASE_URL to be set")
        return _postgres_store(url)
    raise RuntimeError(f"Unsupported ALLOC8_STORE={kind!r}: use 'memory' or 'postgres'.")
