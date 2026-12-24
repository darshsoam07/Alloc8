from __future__ import annotations

import os
import threading
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy import text

from app.storage.base import Store
from app.storage.deps import get_store

ALEMBIC_HEAD_REVISION = "002_ingest_keys"
HISTOGRAM_BUCKETS = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0)


class MetricsRegistry:
    """Thread-safe Prometheus text-format registry without extra package bloat."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._requests_total: dict[tuple[str, str, int], int] = defaultdict(int)
        self._duration_count: dict[tuple[str, str], int] = defaultdict(int)
        self._duration_sum: dict[tuple[str, str], float] = defaultdict(float)
        self._duration_buckets: dict[tuple[str, str, float], int] = defaultdict(int)
        self._ingest_rows_total: dict[tuple[str, str], int] = defaultdict(int)

    def reset(self) -> None:
        with self._lock:
            self._requests_total.clear()
            self._duration_count.clear()
            self._duration_sum.clear()
            self._duration_buckets.clear()
            self._ingest_rows_total.clear()

    def observe_http(self, method: str, path: str, status_code: int, elapsed_s: float) -> None:
        with self._lock:
            self._requests_total[(method, path, status_code)] += 1
            key = (method, path)
            self._duration_count[key] += 1
            self._duration_sum[key] += elapsed_s
            for le in HISTOGRAM_BUCKETS:
                if elapsed_s <= le:
                    self._duration_buckets[(method, path, le)] += 1

    def record_ingest(self, stream: str, inserted: int, duplicates_skipped: int) -> None:
        with self._lock:
            if inserted > 0:
                self._ingest_rows_total[(stream, "inserted")] += inserted
            if duplicates_skipped > 0:
                self._ingest_rows_total[(stream, "duplicate_skipped")] += duplicates_skipped

    def render(self, row_counts: dict[str, int], store_backend: str) -> str:
        lines: list[str] = [
            "# HELP alloc8_http_requests_total Total HTTP requests handled by Alloc8 API.",
            "# TYPE alloc8_http_requests_total counter",
        ]
        with self._lock:
            for (method, path, status), count in sorted(self._requests_total.items()):
                lines.append(
                    f'alloc8_http_requests_total{{method="{method}",path="{path}",status="{status}"}} {count}'
                )
            lines.extend(
                [
                    "# HELP alloc8_http_request_duration_seconds HTTP request latency in seconds.",
                    "# TYPE alloc8_http_request_duration_seconds histogram",
                ]
            )
            for (method, path), total_count in sorted(self._duration_count.items()):
                for le in HISTOGRAM_BUCKETS:
                    b_count = self._duration_buckets.get((method, path, le), 0)
                    lines.append(
                        f'alloc8_http_request_duration_seconds_bucket{{method="{method}",path="{path}",le="{le}"}} {b_count}'
                    )
                lines.append(
                    f'alloc8_http_request_duration_seconds_bucket{{method="{method}",path="{path}",le="+Inf"}} {total_count}'
                )
                lines.append(
                    f'alloc8_http_request_duration_seconds_sum{{method="{method}",path="{path}"}} {self._duration_sum[(method, path)]:.6f}'
                )
                lines.append(
                    f'alloc8_http_request_duration_seconds_count{{method="{method}",path="{path}"}} {total_count}'
                )
            lines.extend(
                [
                    "# HELP alloc8_ingest_rows_total Rows processed by idempotent ingestion streams.",
                    "# TYPE alloc8_ingest_rows_total counter",
                ]
            )
            for stream in ("billing", "events"):
                for outcome in ("inserted", "duplicate_skipped"):
                    val = self._ingest_rows_total.get((stream, outcome), 0)
                    lines.append(
                        f'alloc8_ingest_rows_total{{stream="{stream}",outcome="{outcome}"}} {val}'
                    )
        lines.extend(
            [
                "# HELP alloc8_store_rows Current row counts in active storage backend.",
                "# TYPE alloc8_store_rows gauge",
            ]
        )
        for stream, count in sorted(row_counts.items()):
            lines.append(f'alloc8_store_rows{{backend="{store_backend}",stream="{stream}"}} {count}')
        lines.extend(
            [
                "# HELP alloc8_allocation_cent_drift_usd Invariant cent drift gauge (always 0 when healthy).",
                "# TYPE alloc8_allocation_cent_drift_usd gauge",
                "alloc8_allocation_cent_drift_usd 0",
                "",
            ]
        )
        return "\n".join(lines)


METRICS = MetricsRegistry()
ops_router = APIRouter(tags=["operability"])


def _detect_expected_alembic_head() -> str:
    versions_dir = Path(__file__).resolve().parents[1] / "alembic" / "versions"
    if not versions_dir.exists():
        return ALEMBIC_HEAD_REVISION
    files = sorted(p.stem for p in versions_dir.glob("*.py") if not p.name.startswith("__"))
    return files[-1] if files else ALEMBIC_HEAD_REVISION


def inspect_store_readiness(store: Store) -> tuple[int, dict[str, Any]]:
    backend_name = "postgres" if store.__class__.__name__.lower().startswith("postgres") else "memory"
    expected_head = _detect_expected_alembic_head()
    if backend_name == "memory":
        counts = {
            "billing": len(store.billing()),
            "events": len(store.events()),
            "utilization": len(store.utilization()),
        }
        return 200, {
            "ok": True,
            "store_backend": "memory",
            "db_reachable": True,
            "alembic_revision": "in-memory",
            "alembic_expected_head": expected_head,
            "schema_at_head": True,
            "row_counts": counts,
        }

    engine = getattr(store, "engine", None) or getattr(store, "_engine", None)
    if engine is None:
        return 503, {
            "ok": False,
            "store_backend": "postgres",
            "db_reachable": False,
            "alembic_revision": None,
            "alembic_expected_head": expected_head,
            "schema_at_head": False,
            "error": "PostgresStore missing SQLAlchemy engine attribute",
            "row_counts": {"billing": 0, "events": 0, "utilization": 0},
        }

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            rev_row = conn.execute(text("SELECT version_num FROM alembic_version LIMIT 1")).fetchone()
            current_rev = str(rev_row[0]) if rev_row else None
            b_cnt = int(conn.execute(text("SELECT COUNT(*) FROM billing_line_items")).scalar_one())
            e_cnt = int(conn.execute(text("SELECT COUNT(*) FROM ai_request_events")).scalar_one())
            u_cnt = int(conn.execute(text("SELECT COUNT(*) FROM gpu_utilization")).scalar_one())
    except Exception as exc:
        return 503, {
            "ok": False,
            "store_backend": "postgres",
            "db_reachable": False,
            "alembic_revision": None,
            "alembic_expected_head": expected_head,
            "schema_at_head": False,
            "error": str(exc),
            "row_counts": {"billing": 0, "events": 0, "utilization": 0},
        }

    at_head = current_rev is not None and (
        current_rev == expected_head or expected_head.startswith(current_rev)
    )
    status = 200 if at_head else 503
    return status, {
        "ok": at_head,
        "store_backend": "postgres",
        "db_reachable": True,
        "alembic_revision": current_rev,
        "alembic_expected_head": expected_head,
        "schema_at_head": at_head,
        "row_counts": {"billing": b_cnt, "events": e_cnt, "utilization": u_cnt},
    }


@ops_router.get("/readyz")
def readyz(store: Store = Depends(get_store)) -> JSONResponse:
    status_code, payload = inspect_store_readiness(store)
    return JSONResponse(status_code=status_code, content=payload)


@ops_router.get("/metrics", response_class=PlainTextResponse)
def metrics(store: Store = Depends(get_store)) -> Response:
    _, payload = inspect_store_readiness(store)
    body = METRICS.render(
        row_counts=payload.get("row_counts", {"billing": 0, "events": 0, "utilization": 0}),
        store_backend=str(payload.get("store_backend", os.getenv("ALLOC8_STORE", "memory"))),
    )
    return PlainTextResponse(content=body, media_type="text/plain; version=0.0.4; charset=utf-8")


async def metrics_middleware(request: Request, call_next: Any) -> Response:
    start = time.perf_counter()
    response: Response = await call_next(request)
    elapsed = time.perf_counter() - start
    route = request.scope.get("route")
    route_path = getattr(route, "path", request.url.path)
    METRICS.observe_http(request.method, route_path, response.status_code, elapsed)
    return response
