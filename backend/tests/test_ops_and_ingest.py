from __future__ import annotations

from decimal import Decimal

from fastapi.testclient import TestClient

from app.main import app
from app.ops import METRICS
from app.storage.deps import get_store
from app.storage.memory import MemoryStore


def _make_isolated_client() -> tuple[TestClient, MemoryStore]:
    store = MemoryStore(seed=42, days=90, events_per_day=300)
    app.dependency_overrides[get_store] = lambda: store
    METRICS.reset()
    return TestClient(app), store


def test_readyz_memory_store_healthy() -> None:
    client, _ = _make_isolated_client()
    try:
        res = client.get("/readyz")
        assert res.status_code == 200
        body = res.json()
        assert body["ok"] is True
        assert body["store_backend"] == "memory"
        assert body["db_reachable"] is True
        assert body["row_counts"]["billing"] == 1080
        assert body["row_counts"]["events"] == 22770
        assert body["row_counts"]["utilization"] == 180
    finally:
        app.dependency_overrides.clear()


def test_readyz_postgres_unreachable_returns_503() -> None:
    class PostgresStore:
        def billing(self):
            return []

        def events(self):
            return []

        def utilization(self):
            return []

        def ingest_billing(self, rows):
            return {"received": len(rows), "inserted": 0, "duplicates_skipped": 0}

        def ingest_events(self, rows):
            return {"received": len(rows), "inserted": 0, "duplicates_skipped": 0}

    app.dependency_overrides[get_store] = lambda: PostgresStore()
    client = TestClient(app)
    try:
        res = client.get("/readyz")
        assert res.status_code == 503
        body = res.json()
        assert body["ok"] is False
        assert body["store_backend"] == "postgres"
        assert body["db_reachable"] is False
    finally:
        app.dependency_overrides.clear()


def test_idempotent_billing_ingest_zero_cent_drift() -> None:
    client, _ = _make_isolated_client()
    try:
        before_costs = client.get("/v1/costs?group_by=team").json()
        before_total = sum(Decimal(v) for v in before_costs.values())
        assert before_total == Decimal("108690.84")

        batch = {
            "rows": [
                {
                    "source": "focus-aws-cur",
                    "source_row_key": "cur-2026-12-25-line-0001",
                    "day": 90,
                    "charge_date": "2026-12-25",
                    "service": "checkout-api",
                    "resource": "eks-pod-checkout-7f9d",
                    "team": "commerce",
                    "billed_cost": "125.40",
                },
                {
                    "source": "focus-aws-cur",
                    "source_row_key": "cur-2026-12-25-line-0002",
                    "day": 90,
                    "charge_date": "2026-12-25",
                    "service": "orphan-s3-archive",
                    "resource": "s3://legacy-logs",
                    "team": "",
                    "billed_cost": "19.60",
                },
            ]
        }
        first = client.post("/v1/ingest/billing", json=batch)
        assert first.status_code == 200
        assert first.json() == {
            "stream": "billing",
            "received": 2,
            "inserted": 2,
            "duplicates_skipped": 0,
            "store_backend": "memory",
        }

        after_first = client.get("/v1/costs?group_by=team").json()
        total_after_first = sum(Decimal(v) for v in after_first.values())
        assert total_after_first == Decimal("108835.84")

        # Replay identical batch + in-batch duplicate: zero cent drift guaranteed
        replay_batch = {"rows": [batch["rows"][0], batch["rows"][1], batch["rows"][0]]}
        second = client.post("/v1/ingest/billing", json=replay_batch)
        assert second.status_code == 200
        assert second.json() == {
            "stream": "billing",
            "received": 3,
            "inserted": 0,
            "duplicates_skipped": 3,
            "store_backend": "memory",
        }

        after_replay = client.get("/v1/costs?group_by=team").json()
        total_after_replay = sum(Decimal(v) for v in after_replay.values())
        assert total_after_replay == total_after_first
    finally:
        app.dependency_overrides.clear()


def test_billing_ingest_rejects_binary_float_cost() -> None:
    client, _ = _make_isolated_client()
    try:
        bad_payload = {
            "rows": [
                {
                    "source": "focus-aws-cur",
                    "source_row_key": "float-reject-01",
                    "day": 90,
                    "charge_date": "2026-12-25",
                    "service": "checkout-api",
                    "resource": "pod-1",
                    "team": "commerce",
                    "billed_cost": 12.34,  # raw JSON float rejected on purpose
                }
            ]
        }
        res = client.post("/v1/ingest/billing", json=bad_payload)
        assert res.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_idempotent_otel_event_ingest_and_prometheus_metrics() -> None:
    client, _ = _make_isolated_client()
    try:
        otel_batch = {
            "events": [
                {
                    "source": "otel-collector",
                    "event_key": "trace-9a8b7c6d:span-001",
                    "ts": "2026-12-25T10:15:00Z",
                    "day": 90,
                    "hour": 10,
                    "customer": "c-001",
                    "feature": "support-bot",
                    "task": "classification",
                    "model": "model-small",
                    "input_tokens": 800,
                    "output_tokens": 200,
                    "cached_tokens": 100,
                    "retries": 0,
                    "latency_ms": 310,
                }
            ]
        }
        r1 = client.post("/v1/ingest/events", json=otel_batch)
        assert r1.status_code == 200
        assert r1.json()["inserted"] == 1
        assert r1.json()["duplicates_skipped"] == 0

        r2 = client.post("/v1/ingest/events", json=otel_batch)
        assert r2.status_code == 200
        assert r2.json()["inserted"] == 0
        assert r2.json()["duplicates_skipped"] == 1

        metrics_res = client.get("/metrics")
        assert metrics_res.status_code == 200
        text_body = metrics_res.text
        assert 'alloc8_ingest_rows_total{stream="events",outcome="inserted"} 1' in text_body
        assert 'alloc8_ingest_rows_total{stream="events",outcome="duplicate_skipped"} 1' in text_body
        assert "alloc8_allocation_cent_drift_usd 0" in text_body
    finally:
        app.dependency_overrides.clear()
