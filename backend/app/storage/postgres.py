import os
import uuid

from sqlalchemy import Engine, create_engine, text


def normalize_url(url: str) -> str:
    """Accept postgres:// and postgresql:// and select the psycopg (v3) driver."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def make_engine(url: str | None = None) -> Engine:
    url = url or os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return create_engine(normalize_url(url), pool_pre_ping=True)  # the URL is never logged


class PostgresStore:
    """Reads the same dict shapes as MemoryStore. Money (`cost`) comes back as Decimal."""

    def __init__(self, engine: Engine):
        self._engine = engine

    def billing(self) -> list[dict]:
        sql = "SELECT day, charge_date, service, resource, team, billed_cost FROM billing_line_items ORDER BY id"
        with self._engine.connect() as c:
            return [{"day": r.day, "date": r.charge_date.isoformat(), "service": r.service,
                     "resource": r.resource, "team": r.team, "cost": r.billed_cost} for r in c.execute(text(sql))]

    def events(self) -> list[dict]:
        sql = ("SELECT day, hour, customer_id, feature, task, model, input_tokens, output_tokens, retries, latency_ms "
               "FROM ai_request_events ORDER BY seq")
        with self._engine.connect() as c:
            return [{"day": r.day, "hour": r.hour, "customer": r.customer_id, "feature": r.feature, "task": r.task,
                     "model": r.model, "input_tokens": r.input_tokens, "output_tokens": r.output_tokens,
                     "retries": r.retries, "latency_ms": r.latency_ms} for r in c.execute(text(sql))]

    def utilization(self) -> list[dict]:
        with self._engine.connect() as c:
            return [{"day": r.day, "node": r.node, "util": float(r.util)}  # a ratio, not money
                    for r in c.execute(text("SELECT day, node, util FROM gpu_utilization ORDER BY id"))]

    def ingest_billing(self, rows: list[dict]) -> dict[str, int]:
        inserted = 0
        stmt = text(
            """
            INSERT INTO billing_line_items
                (day, charge_date, service, resource, team, billed_cost, source, source_row_key)
            VALUES
                (:day, :charge_date, :service, :resource, :team, :billed_cost, :source, :source_row_key)
            ON CONFLICT (source, source_row_key) WHERE source_row_key IS NOT NULL
            DO NOTHING
            """
        )
        engine = getattr(self, "engine", None) or self._engine
        with engine.begin() as conn:
            for r in rows:
                res = conn.execute(
                    stmt,
                    {
                        "day": int(r["day"]),
                        "charge_date": r["date"],
                        "service": str(r["service"]),
                        "resource": str(r["resource"]),
                        "team": str(r.get("team", "")),
                        "billed_cost": r["cost"],
                        "source": str(r["source"]),
                        "source_row_key": str(r["source_row_key"]),
                    },
                )
                inserted += int(res.rowcount or 0)
        return {
            "received": len(rows),
            "inserted": inserted,
            "duplicates_skipped": len(rows) - inserted,
        }

    def ingest_events(self, rows: list[dict]) -> dict[str, int]:
        inserted = 0
        stmt = text(
            """
            INSERT INTO ai_request_events
                (event_id, ts, seq, day, hour, customer_id, feature, task, model,
                 input_tokens, output_tokens, cached_tokens, retries, latency_ms, source, event_key)
            VALUES
                (:event_id, :ts, :seq, :day, :hour, :customer_id, :feature, :task, :model,
                 :input_tokens, :output_tokens, :cached_tokens, :retries, :latency_ms, :source, :event_key)
            ON CONFLICT (event_key, ts) WHERE event_key IS NOT NULL
            DO NOTHING
            """
        )
        engine = getattr(self, "engine", None) or self._engine
        with engine.begin() as conn:
            for idx, e in enumerate(rows):
                det_uuid = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{e['source']}:{e['event_key']}"))
                res = conn.execute(
                    stmt,
                    {
                        "event_id": det_uuid,
                        "ts": e["ts"],
                        "seq": idx,
                        "day": int(e["day"]),
                        "hour": int(e["hour"]),
                        "customer_id": str(e["customer"]),
                        "feature": str(e["feature"]),
                        "task": str(e["task"]),
                        "model": str(e["model"]),
                        "input_tokens": int(e["input_tokens"]),
                        "output_tokens": int(e["output_tokens"]),
                        "cached_tokens": int(e.get("cached_tokens", 0)),
                        "retries": int(e.get("retries", 0)),
                        "latency_ms": int(e["latency_ms"]),
                        "source": str(e["source"]),
                        "event_key": str(e["event_key"]),
                    },
                )
                inserted += int(res.rowcount or 0)
        return {
            "received": len(rows),
            "inserted": inserted,
            "duplicates_skipped": len(rows) - inserted,
        }
