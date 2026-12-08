"""Storage interface. Dict shapes are exactly what app.generator.generate() emits.

billing()      -> {"day","date","service","resource","team","cost"}
events()       -> {"day","hour","customer","feature","task","model",
                   "input_tokens","output_tokens","retries","latency_ms"}
utilization()  -> {"day","node","util"}

Implementations must treat the returned lists as read-only snapshots.
"""
from typing import Protocol, runtime_checkable


@runtime_checkable
class Store(Protocol):
    def billing(self) -> list[dict]: ...
    def events(self) -> list[dict]: ...
    def utilization(self) -> list[dict]: ...
