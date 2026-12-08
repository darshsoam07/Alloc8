from ..generator import generate


class MemoryStore:
    """In-memory store backed by the deterministic synthetic generator.

    events_per_day=300 matches what main.py passed before this refactor. Do not change it
    here: it would change every number the API returns.
    """

    def __init__(self, seed: int = 42, days: int = 90, events_per_day: int = 300):
        self._billing, self._events, self._util, _ = generate(seed=seed, days=days, events_per_day=events_per_day)

    def billing(self) -> list[dict]:
        return self._billing

    def events(self) -> list[dict]:
        return self._events

    def utilization(self) -> list[dict]:
        return self._util
