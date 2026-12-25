"""Gapped or late telemetry, `ongoing`, run-rate totals and the simulate endpoint."""
import random
from decimal import Decimal as D

from fastapi.testclient import TestClient

from app.anomalies import build_anomalies
from app.detectors import cost_spikes, idle_gpus
from app.main import app
from app.storage.deps import get_store


def util(node, a, z, v):
    return [{"day": d, "node": node, "util": v} for d in range(a, z + 1)]


def idle(u, billing=()):
    return [a for a in build_anomalies(list(billing), [], u)["alerts"] if a["type"] == "idle_gpu"]


def test_late_starting_node_reports_real_days():
    (a,) = idle(util("late", 40, 90, 0.0))
    assert (a["first_day"], a["last_day"]) == (46, 90)


def test_row_order_does_not_matter():
    u = util("g", 1, 10, 0.6) + util("g", 11, 30, 0.0)
    shuffled = u[:]
    random.Random(1).shuffle(shuffled)
    assert idle_gpus(shuffled) == idle_gpus(u)


def test_late_starting_service_spike_has_its_real_day():
    b = [{"day": d, "date": "", "service": "s", "resource": "compute", "team": "t", "cost": 100.0 if d < 70 else 400.0}
         for d in range(50, 71)]
    assert cost_spikes(b) == [{"service": "s", "day": 70}]
    (a,) = [a for a in build_anomalies(b, [], [])["alerts"] if a["type"] == "cost_spike"]
    assert (a["first_day"], a["impact_usd"]) == (70, "300.00")


def test_terminated_node_is_not_ongoing():
    (a,) = idle(util("dead", 1, 10, 0.6) + util("dead", 11, 60, 0.0) + util("alive", 1, 90, 0.6))
    assert a["details"]["ongoing"] is False


def test_billing_alone_can_advance_the_latest_day():
    bill = [{"day": 91, "date": "", "service": "x", "resource": "compute", "team": "t", "cost": 1.0}]
    (a,) = idle(util("g", 1, 90, 0.0), bill)
    assert a["details"]["ongoing"] is False


def test_recovered_on_the_latest_day_is_not_ongoing():
    (a,) = idle(util("g", 1, 20, 0.0) + util("g", 21, 21, 0.5))  # 7-day mean still below threshold
    assert a["last_day"] == 21 and a["details"]["ongoing"] is False


# gpu "old": two ended episodes. gpu "now": one ended, one ongoing. All nodes billed 100/day.
U = ([{"day": d, "node": "old", "util": 0.0 if (10 <= d <= 25 or 40 <= d <= 60) else 0.6} for d in range(1, 91)]
     + [{"day": d, "node": "now", "util": 0.0 if (10 <= d <= 25 or d >= 70) else 0.6} for d in range(1, 91)])
B = [{"day": d, "date": "", "service": n, "resource": "gpu", "team": "shared", "cost": 100.0} for n in ("old", "now") for d in range(1, 91)]


class Store:
    def billing(self): return B
    def events(self): return []
    def utilization(self): return U


def simulate(ids):
    app.dependency_overrides[get_store] = lambda: Store()
    try:
        r = TestClient(app).get("/v1/anomalies/simulate", params=[("alert_id", i) for i in ids])
        assert r.status_code == 200
        return r.json()
    finally:
        app.dependency_overrides.clear()


def test_summary_counts_one_ended_episode_per_node_and_skips_ongoing_nodes():
    s = build_anomalies(B, [], U)["summary"]
    assert (s["ongoing_monthly_waste_usd"], s["ended_monthly_run_rate_usd"]) == ("3000.00", "2823.53")  # "old": latest run is days 45-61; day 61 is healthy but still flagged, so 1600/17 x 30


def test_simulate_all_matches_summary_and_dedupes_repeats():
    report = build_anomalies(B, [], U)
    ids = [a["id"] for a in report["alerts"]]
    r = simulate(ids + ids + ["gone", "gone"])
    assert sorted(r["matched_ids"]) == sorted(ids) and r["unknown_ids"] == ["gone"]
    for key in ("estimated_waste_usd", "unattributed_usd", "ongoing_monthly_waste_usd", "ended_monthly_run_rate_usd"):
        assert r[key] == report["summary"][key]


def test_deselecting_the_ongoing_alert_does_not_turn_the_node_into_a_recurrence():
    ended_of_now = [a["id"] for a in build_anomalies(B, [], U)["alerts"] if a["entity"] == "now" and not a["details"]["ongoing"]]
    r = simulate(ended_of_now)
    assert r["ongoing_monthly_waste_usd"] == "0.00" and r["ended_monthly_run_rate_usd"] == "0.00"
    assert D(r["estimated_waste_usd"]) > 0


def test_simulate_nothing_is_all_zero():
    r = simulate([])
    assert r["matched_ids"] == [] and r["unknown_ids"] == []
    assert {v for k, v in r.items() if k.endswith("_usd")} == {"0.00"}
