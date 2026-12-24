from ..generator import generate


class MemoryStore:
    """In-memory store backed by the deterministic synthetic generator.

    events_per_day=300 matches what main.py passed before this refactor. Do not change it
    here: it would change every number the API returns.
    """

    def __init__(self, seed: int = 42, days: int = 90, events_per_day: int = 300):
        self._billing, self._events, self._util, _ = generate(seed=seed, days=days, events_per_day=events_per_day)
        self._billing_keys: set[tuple[str, str]] = set()
        self._event_keys: set[tuple[str, str]] = set()

    def billing(self) -> list[dict]:
        return self._billing

    def events(self) -> list[dict]:
        return self._events

    def utilization(self) -> list[dict]:
        return self._util

    def ingest_billing(self, rows: list[dict]) -> dict[str, int]:
        inserted = 0
        skipped = 0
        for r in rows:
            key = (str(r["source"]), str(r["source_row_key"]))
            if key in self._billing_keys:
                skipped += 1
                continue
            self._billing_keys.add(key)
            self._billing.append(
                {
                    "day": int(r["day"]),
                    "date": str(r["date"]),
                    "service": str(r["service"]),
                    "resource": str(r["resource"]),
                    "team": str(r.get("team", "")),
                    "cost": float(r["cost"]),
                }
            )
            inserted += 1
        return {"received": len(rows), "inserted": inserted, "duplicates_skipped": skipped}

    def ingest_events(self, rows: list[dict]) -> dict[str, int]:
        inserted = 0
        skipped = 0
        for e in rows:
            ts_iso = e["ts"].isoformat() if hasattr(e["ts"], "isoformat") else str(e["ts"])
            key = (str(e["event_key"]), ts_iso)
            if key in self._event_keys:
                skipped += 1
                continue
            self._event_keys.add(key)
            self._events.append(
                {
                    "day": int(e["day"]),
                    "hour": int(e["hour"]),
                    "customer": str(e["customer"]),
                    "feature": str(e["feature"]),
                    "task": str(e["task"]),
                    "model": str(e["model"]),
                    "input_tokens": int(e["input_tokens"]),
                    "output_tokens": int(e["output_tokens"]),
                    "retries": int(e.get("retries", 0)),
                    "latency_ms": int(e["latency_ms"]),
                }
            )
            inserted += 1
        return {"received": len(rows), "inserted": inserted, "duplicates_skipped": skipped}
