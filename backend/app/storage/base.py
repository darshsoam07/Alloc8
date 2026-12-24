"""Storage interface. Dict shapes are exactly what app.generator.generate() emits.

billing()      -> {"day","date","service","resource","team","cost"}
events()       -> {"day","hour","customer","feature","task","model",
                   "input_tokens","output_tokens","retries","latency_ms"}
utilization()  -> {"day","node","util"}

Implementations must treat the returned lists as read-only snapshots.
"""
from typing import Any, Protocol, runtime_checkable


@runtime_checkable
class Store(Protocol):
    def billing(self) -> list[dict[str, Any]]: ...
    def events(self) -> list[dict[str, Any]]: ...
    def utilization(self) -> list[dict[str, Any]]: ...
    def ingest_billing(self, rows: list[dict[str, Any]]) -> dict[str, int]: ...
    def ingest_events(self, rows: list[dict[str, Any]]) -> dict[str, int]: ...
