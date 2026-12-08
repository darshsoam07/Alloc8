"""Store contract: every Store implementation must pass this. Add new stores to STORES."""
from decimal import Decimal as D

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.storage import MemoryStore, Store
from app.storage.deps import get_store

STORES = {"memory": MemoryStore}
BILLING_KEYS = {"day", "date", "service", "resource", "team", "cost"}
EVENT_KEYS = {"day", "hour", "customer", "feature", "task", "model", "input_tokens", "output_tokens", "retries", "latency_ms"}
UTIL_KEYS = {"day", "node", "util"}


@pytest.fixture(params=list(STORES))
def store(request):
    return STORES[request.param]()


def test_implements_protocol(store):
    assert isinstance(store, Store)


@pytest.mark.parametrize("method,keys", [("billing", BILLING_KEYS), ("events", EVENT_KEYS), ("utilization", UTIL_KEYS)])
def test_returns_nonempty_dicts_with_generator_keys(store, method, keys):
    rows = getattr(store, method)()
    assert isinstance(rows, list) and rows and all(isinstance(r, dict) for r in rows)
    assert keys <= set(rows[0]) and keys <= set(rows[-1])


def test_billing_total_is_positive_decimal(store):
    assert sum(D(str(r["cost"])) for r in store.billing()) > 0


def test_repeated_calls_are_equal(store):
    assert store.billing() == store.billing() and store.events() == store.events() and store.utilization() == store.utilization()


def test_get_store_is_cached_memory_by_default(monkeypatch):
    monkeypatch.delenv("ALLOC8_STORE", raising=False)
    assert isinstance(get_store(), MemoryStore) and get_store() is get_store()


def test_get_store_rejects_unsupported_kind(monkeypatch):
    monkeypatch.setenv("ALLOC8_STORE", "postgres")
    with pytest.raises(RuntimeError):
        get_store()


class _TinyStore:
    def billing(self): return [{"day": 1, "date": "2026-01-01", "service": "svc", "resource": "compute", "team": "platform", "cost": 10.0}]
    def events(self): return []
    def utilization(self): return []


def test_endpoints_read_from_the_injected_store():
    app.dependency_overrides[get_store] = lambda: _TinyStore()
    try:
        assert TestClient(app).get("/v1/costs?group_by=team").json() == {"platform": "10.0"}
    finally:
        app.dependency_overrides.clear()
