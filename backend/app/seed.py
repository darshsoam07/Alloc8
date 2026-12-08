"""Load the deterministic synthetic dataset into Postgres. Idempotent: truncates and reloads.

Usage:  DATABASE_URL=... python -m app.seed
"""
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from sqlalchemy import Engine, text

from .generator import START, generate
from .storage.postgres import make_engine


def seed(engine: Engine, seed: int = 42, days: int = 90, events_per_day: int = 300) -> dict:
    billing, events, util, _ = generate(seed=seed, days=days, events_per_day=events_per_day)
    ev_rows = [{
        "event_id": f"evt-{i:09d}", "seq": i,
        "ts": datetime.combine(START + timedelta(days=e["day"] - 1), time(e["hour"]), tzinfo=timezone.utc),
        "day": e["day"], "hour": e["hour"], "customer": e["customer"], "feature": e["feature"], "task": e["task"],
        "model": e["model"], "in": e["input_tokens"], "out": e["output_tokens"], "retries": e["retries"],
        "lat": e["latency_ms"]} for i, e in enumerate(events, start=1)]
    with engine.begin() as c:
        c.execute(text("TRUNCATE billing_line_items, ai_request_events, gpu_utilization RESTART IDENTITY"))
        c.execute(text(
            "INSERT INTO billing_line_items (day, charge_date, service, resource, team, billed_cost, source, source_row_key) "
            "VALUES (:day, :date, :service, :resource, :team, :cost, 'synthetic', :key)"),
            [{**b, "cost": Decimal(str(b["cost"])), "key": f"synthetic-{i}"} for i, b in enumerate(billing, start=1)])
        c.execute(text(
            "INSERT INTO ai_request_events (event_id, ts, seq, day, hour, customer_id, feature, task, model, "
            "input_tokens, output_tokens, retries, latency_ms) VALUES (:event_id, :ts, :seq, :day, :hour, :customer, "
            ":feature, :task, :model, :in, :out, :retries, :lat)"), ev_rows)
        c.execute(text("INSERT INTO gpu_utilization (day, node, util) VALUES (:day, :node, :util)"),
                  [{**u, "util": Decimal(str(u["util"]))} for u in util])
    return {"billing": len(billing), "events": len(events), "utilization": len(util)}


if __name__ == "__main__":
    print("seeded:", seed(make_engine()))
