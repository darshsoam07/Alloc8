import os
from functools import lru_cache

from .base import Store
from .memory import MemoryStore


@lru_cache(maxsize=1)
def _memory_store() -> Store:
    # Built once: generate() costs ~77 ms, which must not be paid on every request.
    return MemoryStore()


def get_store() -> Store:
    """FastAPI dependency. ALLOC8_STORE=memory|postgres (default memory). Tests override via
    app.dependency_overrides[get_store]."""
    kind = os.getenv("ALLOC8_STORE", "memory").strip().lower()
    if kind == "memory":
        return _memory_store()
    raise RuntimeError(f"Unsupported ALLOC8_STORE={kind!r}: only 'memory' exists in this commit.")
