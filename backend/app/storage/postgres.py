import os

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
