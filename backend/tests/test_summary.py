from decimal import Decimal as D

from fastapi.testclient import TestClient

from app.main import app
from app.storage.deps import get_store

client = TestClient(app)


def test_summary_agrees_with_the_detail_endpoints():
    s = client.get("/v1/summary").json()
    teams = client.get("/v1/costs?group_by=team").json()
    units = client.get("/v1/unit-economics?by=model").json()
    assert D(s["total_spend_usd"]) == sum(map(D, teams.values()))
    assert D(s["unallocated_usd"]) == D(teams["unallocated"])
    assert s["ai_requests"] == sum(u["requests"] for u in units.values())
    assert abs(D(s["ai_request_cost_usd"]) - sum(D(u["cost"]) for u in units.values())) <= D("0.01")


def test_empty_store():
    class Empty:
        def billing(self): return []
        def events(self): return []
    app.dependency_overrides[get_store] = lambda: Empty()
    try:
        assert client.get("/v1/summary").json() == {"total_spend_usd": "0.00", "unallocated_usd": "0.00",
            "ai_request_cost_usd": "0.00", "ai_requests": 0, "ai_cost_per_request_usd": None}
    finally:
        app.dependency_overrides.clear()
