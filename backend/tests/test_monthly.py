"""Monthly figures: optional route volume, and run rate for recurring (idle GPU) waste only."""
from decimal import Decimal as D

import pytest
from fastapi.testclient import TestClient

from app.anomalies import build_anomalies
from app.main import app
from app.storage import MemoryStore

BODY = dict(task="classification", quality_floor=0.9, latency_ms=5000, avg_in=900, avg_out=300, current_model="model-large")
MONTHLY = {"est_monthly_cost_usd", "current_monthly_cost_usd", "est_monthly_savings_usd"}
client = TestClient(app)


def post(**extra):
    return client.post("/v1/route/recommend", json={**BODY, **extra})


def test_omitted_or_null_volume_adds_nothing():
    plain = post().json()
    assert not MONTHLY & set(plain) and not MONTHLY & set(plain["candidates"][0])
    assert post(monthly_requests=None).json() == plain


def test_volume_adds_monthly_money_and_changes_nothing_else():
    plain, r = post().json(), post(monthly_requests=1_000_000).json()
    assert (r["est_monthly_cost_usd"], r["current_monthly_cost_usd"], r["est_monthly_savings_usd"]) == ("315.00", "10500.00", "10185.00")
    by = {c["model"]: c for c in r["candidates"]}
    assert (by["model-mid"]["est_monthly_cost_usd"], by["model-mid"]["est_monthly_savings_usd"]) == ("2100.00", "8400.00")
    assert by["model-large"]["est_monthly_savings_usd"] == "0.00"
    assert {k: v for k, v in r.items() if k not in MONTHLY | {"candidates"}} == {k: v for k, v in plain.items() if k != "candidates"}
    assert [{k: v for k, v in c.items() if k not in MONTHLY} for c in r["candidates"]] == plain["candidates"]


@pytest.mark.parametrize("n", [1, 7, 12345, 1_000_000_000])
def test_displayed_figures_always_reconcile(n):
    for c in post(monthly_requests=n).json()["candidates"]:
        assert D(c["current_monthly_cost_usd"]) - D(c["est_monthly_cost_usd"]) == D(c["est_monthly_savings_usd"])


def test_no_qualifying_model_keeps_current_cost_and_nulls_the_rest():
    r = client.post("/v1/route/recommend", json={**BODY, "task": "code", "monthly_requests": 1000}).json()
    assert r["current_monthly_cost_usd"] == "10.50"
    assert r["est_monthly_cost_usd"] is None and r["est_monthly_savings_usd"] is None
    assert all(c["est_monthly_cost_usd"] for c in r["candidates"])


@pytest.mark.parametrize("bad", [0, -1, 1_000_000_001, 1.5])
def test_volume_bounds(bad):
    assert post(monthly_requests=bad).status_code == 422


def test_run_rate_only_for_idle_gpu_and_flags_ended_episodes():
    s = MemoryStore()
    alerts = build_anomalies(s.billing(), s.events(), s.utilization())["alerts"]
    for a in alerts:
        if a["type"] != "idle_gpu":
            assert a["monthly_run_rate_usd"] is None and a["monthly_run_rate_basis"] is None
    (idle,) = [a for a in alerts if a["type"] == "idle_gpu"]
    exact = D(idle["impact_usd"]) / idle["details"]["flagged_days"] * 30
    assert abs(D(idle["monthly_run_rate_usd"]) - exact) <= D("0.01")
    assert idle["details"]["ongoing"] is False  # recovered on day 60 of 90
    assert "ended" in idle["monthly_run_rate_basis"]


def test_run_rate_marks_an_episode_that_is_still_running():
    util = [{"day": i, "node": "g", "util": 0.6 if i <= 10 else 0.0} for i in range(1, 25)]
    (a,) = build_anomalies([], [], util)["alerts"]
    assert a["details"]["ongoing"] is True and "ended" not in a["monthly_run_rate_basis"]
