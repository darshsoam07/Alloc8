"""GET /v1/anomalies: HTTP contract on the default store and on an injected one."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.storage.deps import get_store

ALERT_KEYS = {"id", "type", "severity", "title", "entity", "first_day", "last_day",
              "impact_usd", "impact_kind", "impact_basis", "details", "remediation",
              "monthly_run_rate_usd", "monthly_run_rate_basis"}
SUMMARY_KEYS = {"total", "by_severity", "by_type", "estimated_waste_usd", "unattributed_usd",
                "ongoing_monthly_waste_usd", "ended_monthly_run_rate_usd"}


class _Empty:
    def billing(self): return []
    def events(self): return []
    def utilization(self): return []


@pytest.fixture
def client():
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_default_store_returns_the_four_planted_anomalies(client):
    r = client.get("/v1/anomalies")
    assert r.status_code == 200 and r.headers["content-type"] == "application/json"
    body = r.json()
    assert set(body) == {"alerts", "summary"} and set(body["summary"]) == SUMMARY_KEYS
    assert all(set(a) == ALERT_KEYS for a in body["alerts"])
    assert {a["type"] for a in body["alerts"]} == {"cost_spike", "idle_gpu", "token_runaway", "untagged_spend"}
    assert body["summary"]["total"] == len(body["alerts"]) == 4
    assert body["summary"]["by_severity"] == {"critical": 2, "warning": 2, "info": 0}


def test_money_is_serialised_as_strings(client):
    body = client.get("/v1/anomalies").json()
    assert all(isinstance(a["impact_usd"], str) for a in body["alerts"])
    assert isinstance(body["summary"]["estimated_waste_usd"], str)


def test_repeated_calls_are_identical(client):
    assert client.get("/v1/anomalies").json() == client.get("/v1/anomalies").json()


def test_empty_store_yields_a_valid_empty_report(client):
    app.dependency_overrides[get_store] = lambda: _Empty()
    r = client.get("/v1/anomalies")
    assert r.status_code == 200 and r.json()["alerts"] == [] and r.json()["summary"]["total"] == 0


def test_route_is_read_only_and_documented(client):
    assert client.post("/v1/anomalies").status_code == 405
    assert "/v1/anomalies" in app.openapi()["paths"]
