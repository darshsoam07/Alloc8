"""Store contract: every Store implementation must pass this. Postgres runs only when DATABASE_URL is set
(the schema must already be migrated: `alembic upgrade head`)."""
import os
from datetime import datetime, timezone
from decimal import Decimal as D

import pytest
from fastapi.testclient import TestClient

from app.allocation import allocate
from app.main import app
from app.storage import MemoryStore, Store
from app.storage.deps import get_store

PG_URL = os.getenv("DATABASE_URL")
needs_pg = pytest.mark.skipif(not PG_URL, reason="DATABASE_URL not set")
BILLING_KEYS = {"day", "date", "service", "resource", "team", "cost"}
EVENT_KEYS = {"day", "hour", "customer", "feature", "task", "model", "input_tokens", "output_tokens", "retries", "latency_ms"}
UTIL_KEYS = {"day", "node", "util"}


@pytest.fixture(scope="session")
def pg_store():
    from app.seed import seed
    from app.storage.postgres import PostgresStore, make_engine
    engine = make_engine(PG_URL)
    seed(engine)
    return PostgresStore(engine)


@pytest.fixture(scope="session")
def mem_store():
    return MemoryStore()


@pytest.fixture(params=["memory", pytest.param("postgres", marks=needs_pg)])
def store(request, mem_store):
    return mem_store if request.param == "memory" else request.getfixturevalue("pg_store")


def test_implements_protocol(store):
    assert isinstance(store, Store)


@pytest.mark.parametrize("method,keys", [("billing", BILLING_KEYS), ("events", EVENT_KEYS), ("utilization", UTIL_KEYS)])
def test_returns_nonempty_dicts_with_exact_generator_keys(store, method, keys):
    rows = getattr(store, method)()
    assert isinstance(rows, list) and rows and all(isinstance(r, dict) for r in rows)
    assert set(rows[0]) == keys and set(rows[-1]) == keys


def test_billing_total_is_positive_decimal(store):
    assert sum(D(str(r["cost"])) for r in store.billing()) > 0


def test_repeated_calls_are_equal(store):
    assert store.billing() == store.billing() and store.events() == store.events() and store.utilization() == store.utilization()


def test_zero_leakage_on_every_store(store):
    alloc, _ = allocate(store.billing(), store.events())
    assert sum(alloc.values()) == sum(D(str(r["cost"])) for r in store.billing())


def test_get_store_is_cached_memory_by_default(monkeypatch):
    monkeypatch.delenv("ALLOC8_STORE", raising=False)
    assert isinstance(get_store(), MemoryStore) and get_store() is get_store()


def test_get_store_rejects_unsupported_kind(monkeypatch):
    monkeypatch.setenv("ALLOC8_STORE", "mongodb")
    with pytest.raises(RuntimeError):
        get_store()


def test_postgres_kind_requires_database_url(monkeypatch):
    monkeypatch.setenv("ALLOC8_STORE", "postgres")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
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


# ---- memory vs postgres parity (same seed must give the same data) ----
@needs_pg
def test_parity_billing(mem_store, pg_store):
    m, p = mem_store.billing(), pg_store.billing()
    assert len(m) == len(p)
    for a, b in zip(m, p):
        assert {k: a[k] for k in BILLING_KEYS - {"cost"}} == {k: b[k] for k in BILLING_KEYS - {"cost"}}
        assert D(str(a["cost"])) == b["cost"]  # compared as Decimal, not as strings


@needs_pg
def test_parity_events_and_utilization(mem_store, pg_store):
    assert mem_store.events() == pg_store.events()
    assert mem_store.utilization() == pg_store.utilization()


def _returning(store):
    return lambda: store  # closure: a lambda default arg would be treated as a request parameter


@needs_pg
@pytest.mark.parametrize("path", ["/v1/costs?group_by=team", "/v1/costs?group_by=service", "/v1/costs?group_by=day",
                                  "/v1/unit-economics?by=customer", "/v1/unit-economics?by=model"])
def test_parity_api_responses(path, mem_store, pg_store):
    out = {}
    for name, s in (("mem", mem_store), ("pg", pg_store)):
        app.dependency_overrides[get_store] = _returning(s)
        try:
            out[name] = TestClient(app).get(path).json()
        finally:
            app.dependency_overrides.clear()
    assert out["mem"].keys() == out["pg"].keys()
    def num(v): return {k: D(x) if isinstance(x, str) else {kk: D(vv) if isinstance(vv, str) else vv for kk, vv in x.items()}
                        for k, x in v.items()}
    assert num(out["mem"]) == num(out["pg"])


@needs_pg
def test_seed_is_idempotent(pg_store):
    from app.seed import seed
    before = (len(pg_store.billing()), len(pg_store.events()), len(pg_store.utilization()))
    seed(pg_store._engine)
    assert (len(pg_store.billing()), len(pg_store.events()), len(pg_store.utilization())) == before


# ---- anomaly detection must behave identically on every store ----
def test_detectors_run_on_every_store(store):
    from app.detectors import cost_spikes, idle_gpus, token_runaways, untagged_pct
    billing, events, util = store.billing(), store.events(), store.utilization()
    assert {"service": "checkout-api", "day": 61} in cost_spikes(billing)
    assert {i["node"] for i in idle_gpus(util)} == {"gpu-node-02"}
    assert {r["customer"] for r in token_runaways(events)} == {"c-017"}
    pct = untagged_pct(billing)
    assert isinstance(pct, float) and 14 <= pct <= 16  # float on every store, never Decimal


def _anomalies(store):
    app.dependency_overrides[get_store] = _returning(store)
    try:
        r = TestClient(app).get("/v1/anomalies")
        assert r.status_code == 200
        return r.json()
    finally:
        app.dependency_overrides.clear()


def test_anomalies_endpoint_finds_all_four_planted_anomalies_on_every_store(store):
    body = _anomalies(store)
    assert {(a["type"], a["entity"]) for a in body["alerts"]} == {
        ("cost_spike", "checkout-api"), ("idle_gpu", "gpu-node-02"),
        ("token_runaway", "c-017"), ("untagged_spend", "billing")}
    assert body["summary"]["total"] == 4


@needs_pg
def test_parity_detector_outputs(mem_store, pg_store):
    from app import detectors
    for name, source in (("cost_spikes", "billing"), ("idle_gpus", "utilization"),
                         ("token_runaways", "events"), ("untagged_pct", "billing")):
        fn = getattr(detectors, name)
        assert fn(getattr(mem_store, source)()) == fn(getattr(pg_store, source)()), name


@needs_pg
def test_parity_anomalies_response_is_exactly_equal(mem_store, pg_store):
    assert _anomalies(mem_store) == _anomalies(pg_store)  # money is strings, so this is exact, not approximate


@needs_pg
def test_parity_summary(mem_store, pg_store):
    def get(store):
        app.dependency_overrides[get_store] = _returning(store)
        try:
            return TestClient(app).get("/v1/summary").json()
        finally:
            app.dependency_overrides.clear()
    assert get(mem_store) == get(pg_store)


@needs_pg
def test_parity_simulate(mem_store, pg_store):
    def get(store):
        app.dependency_overrides[get_store] = _returning(store)
        try:
            client = TestClient(app)
            ids = [a["id"] for a in client.get("/v1/anomalies").json()["alerts"]]
            return client.get("/v1/anomalies/simulate", params=[("alert_id", i) for i in ids]).json()
        finally:
            app.dependency_overrides.clear()
    assert get(mem_store) == get(pg_store)


def test_store_ingest_idempotency_contract(store):
    billing_batch = [
        {
            "source": "contract-suite",
            "source_row_key": "contract-b-001",
            "day": 90,
            "date": "2026-12-25",
            "service": "checkout-api",
            "resource": "pod-contract-1",
            "team": "commerce",
            "cost": D("33.25"),
        }
    ]
    first_b = store.ingest_billing(billing_batch)
    second_b = store.ingest_billing(billing_batch)
    assert first_b == {"received": 1, "inserted": 1, "duplicates_skipped": 0}
    assert second_b == {"received": 1, "inserted": 0, "duplicates_skipped": 1}

    event_batch = [
        {
            "source": "contract-suite",
            "event_key": "contract-trace-1:span-1",
            "ts": datetime(2026, 12, 25, 12, 0, tzinfo=timezone.utc),
            "day": 90,
            "hour": 12,
            "customer": "c-001",
            "feature": "support-bot",
            "task": "classification",
            "model": "model-small",
            "input_tokens": 500,
            "output_tokens": 120,
            "cached_tokens": 50,
            "retries": 0,
            "latency_ms": 280,
        }
    ]
    first_e = store.ingest_events(event_batch)
    second_e = store.ingest_events(event_batch)
    assert first_e == {"received": 1, "inserted": 1, "duplicates_skipped": 0}
    assert second_e == {"received": 1, "inserted": 0, "duplicates_skipped": 1}
