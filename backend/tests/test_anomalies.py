"""Anomaly alerts: planted-anomaly recall, impact arithmetic against independent oracles,
severity boundaries, run grouping and edge cases. Only tests may read the ground-truth labels."""
import copy
import json
import os
import re
import tempfile
from decimal import Decimal as D, ROUND_HALF_UP

import pytest

from app.anomalies import IDLE_REFERENCE_UTIL, build_anomalies
from app.detectors import idle_gpus
from app.generator import generate

CENT = D("0.01")
MONEY = re.compile(r"^\d+\.\d{2}$")
ALERT_KEYS = {"id", "type", "severity", "title", "entity", "first_day", "last_day",
              "impact_usd", "impact_kind", "impact_basis", "details", "remediation",
              "monthly_run_rate_usd", "monthly_run_rate_basis"}
TYPES = {"cost_spike", "idle_gpu", "token_runaway", "untagged_spend"}


def d(x):
    return D(str(x))


@pytest.fixture(scope="module")
def data():
    with tempfile.TemporaryDirectory() as tmp:
        billing, events, util, _ = generate(events_per_day=300, out_dir=tmp)  # volume MemoryStore uses
        labels = json.load(open(os.path.join(tmp, "ground_truth", "labels.json")))
    return billing, events, util, labels


@pytest.fixture(scope="module")
def result(data):
    billing, events, util, _ = data
    return build_anomalies(billing, events, util)


def of_type(res, t):
    return [a for a in res["alerts"] if a["type"] == t]


# ---------------------------------------------------------------- planted recall
def test_one_alert_per_planted_anomaly_and_nothing_else(result):
    assert {t: len(of_type(result, t)) for t in TYPES} == {t: 1 for t in TYPES}


def test_every_alert_has_the_exact_schema(result):
    for a in result["alerts"]:
        assert set(a) == ALERT_KEYS
        assert a["type"] in TYPES and a["severity"] in {"critical", "warning", "info"}
        assert MONEY.match(a["impact_usd"]) and d(a["impact_usd"]) >= 0
        assert a["impact_kind"] in {"estimated_waste", "unattributed_spend"}
        assert isinstance(a["first_day"], int) and a["first_day"] <= a["last_day"]
        assert a["title"] and a["impact_basis"] and a["remediation"] and isinstance(a["details"], dict)


def test_planted_cost_spike_a1(data, result):
    billing, *_ = data
    (a,) = of_type(result, "cost_spike")
    assert (a["entity"], a["first_day"], a["last_day"], a["severity"]) == ("checkout-api", 61, 61, "critical")

    def day_cost(day):
        return sum(d(l["cost"]) for l in billing if l["service"] == "checkout-api" and l["day"] == day and l["team"] != "shared")

    baseline = sum(day_cost(x) for x in range(47, 61)) / 14  # the 14 days before day 61
    expected = (day_cost(61) - baseline).quantize(CENT, ROUND_HALF_UP)
    assert d(a["impact_usd"]) == expected and a["impact_kind"] == "estimated_waste"
    assert a["details"]["observed_usd"] == str(day_cost(61).quantize(CENT))
    assert D(a["details"]["ratio"]) >= 2


def test_planted_idle_gpu_a2_run_and_impact(data, result):
    billing, _, util, labels = data
    (a,) = of_type(result, "idle_gpu")
    lo, hi = labels["A2"]["days"]
    assert a["entity"] == labels["A2"]["node"] and lo <= a["first_day"] <= a["last_day"] <= hi
    days = {h["day"] for h in idle_gpus(util)}
    assert (a["first_day"], a["last_day"], a["details"]["flagged_days"]) == (min(days), max(days), len(days))
    cost = {(l["service"], l["day"]): d(l["cost"]) for l in billing if l["resource"] == "gpu"}
    u = {(r["node"], r["day"]): d(r["util"]) for r in util}
    expected = sum(cost[(a["entity"], x)] * max(D(0), 1 - u[(a["entity"], x)] / IDLE_REFERENCE_UTIL) for x in days)
    assert d(a["impact_usd"]) == expected.quantize(CENT, ROUND_HALF_UP)
    assert a["severity"] == "warning"  # 25 flagged days < 30


def test_planted_token_runaway_a4_groups_both_hours_into_one_alert(data, result):
    _, events, _, labels = data
    (a,) = of_type(result, "token_runaway")
    assert (a["entity"], a["first_day"], a["last_day"]) == (labels["A4"]["customer"], 75, 75)
    assert a["details"]["hours"] == [2, 3] and a["severity"] == "critical"
    assert a["details"]["retries_total"] == sum(e["retries"] for e in events if e["customer"] == "c-017" and e["day"] == 75 and e["hour"] in (2, 3))
    assert d(a["impact_usd"]) > 0


def test_planted_untagged_spend_a3(data, result):
    billing, *_ = data
    (a,) = of_type(result, "untagged_spend")
    untagged = sum(d(l["cost"]) for l in billing if l["team"] is None)
    assert d(a["impact_usd"]) == untagged.quantize(CENT, ROUND_HALF_UP)
    assert a["impact_kind"] == "unattributed_spend" and a["severity"] == "warning"
    assert abs(float(a["details"]["pct"]) - 15) <= 1 and a["entity"] == "billing"


# ---------------------------------------------------------------- summary & ordering
def test_summary_is_consistent_with_alerts(result):
    s, alerts = result["summary"], result["alerts"]
    assert s["total"] == len(alerts)
    assert set(s["by_severity"]) == {"critical", "warning", "info"} and sum(s["by_severity"].values()) == len(alerts)
    assert set(s["by_type"]) == TYPES and sum(s["by_type"].values()) == len(alerts)
    waste = sum(d(a["impact_usd"]) for a in alerts if a["impact_kind"] == "estimated_waste")
    unattributed = sum(d(a["impact_usd"]) for a in alerts if a["impact_kind"] == "unattributed_spend")
    assert d(s["estimated_waste_usd"]) == waste and d(s["unattributed_usd"]) == unattributed


def test_alerts_sorted_by_severity_then_impact(result):
    rank = {"critical": 0, "warning": 1, "info": 2}
    keys = [(rank[a["severity"]], -d(a["impact_usd"]), a["id"]) for a in result["alerts"]]
    assert keys == sorted(keys)


def test_alert_ids_are_unique_and_stable(data, result):
    ids = [a["id"] for a in result["alerts"]]
    assert len(ids) == len(set(ids))
    assert build_anomalies(*data[:3]) == result  # deterministic


def test_inputs_are_not_mutated(data):
    billing, events, util, _ = data
    snapshot = copy.deepcopy((billing, events, util))
    build_anomalies(billing, events, util)
    assert (billing, events, util) == snapshot


# ---------------------------------------------------------------- severity boundaries (synthetic)
def _bill(service, day, cost, team="t", resource="compute"):
    return {"day": day, "date": f"d{day}", "service": service, "resource": resource, "team": team, "cost": cost}


def _spike_billing(day21_costs):
    out = []
    for svc, spike in day21_costs.items():
        out += [_bill(svc, day, 100.0) for day in range(1, 21)] + [_bill(svc, 21, spike)]
    return out


@pytest.mark.parametrize("spike,severity,ratio", [(150.0, "warning", "1.50"), (199.0, "warning", "1.99"),
                                                  (200.0, "critical", "2.00"), (250.0, "critical", "2.50")])
def test_cost_spike_severity_boundary_at_2x(spike, severity, ratio):
    res = build_anomalies(_spike_billing({"svc": spike}), [], [])
    (a,) = of_type(res, "cost_spike")
    assert (a["severity"], a["details"]["ratio"], a["entity"], a["first_day"]) == (severity, ratio, "svc", 21)
    assert d(a["impact_usd"]) == D(str(spike)) - 100


def _util(node, lows, highs=10):
    return [{"day": i + 1, "node": node, "util": 0.6} for i in range(highs)] + \
           [{"day": highs + i + 1, "node": node, "util": 0.02} for i in range(lows)]


@pytest.mark.parametrize("low_days,flagged,severity", [(35, 29, "warning"), (36, 30, "critical")])
def test_idle_gpu_severity_boundary_at_30_flagged_days(low_days, flagged, severity):
    res = build_anomalies([], [], _util("gpu-x", low_days))
    (a,) = of_type(res, "idle_gpu")
    assert (a["details"]["flagged_days"], a["severity"]) == (flagged, severity)


def test_idle_gpu_two_separate_spans_become_two_alerts():
    util = [{"day": i, "node": "gpu-x", "util": 0.6 if not (21 <= i <= 40 or 61 <= i <= 80) else 0.02} for i in range(1, 101)]
    res = build_anomalies([], [], util)
    spans = sorted((a["first_day"], a["last_day"]) for a in of_type(res, "idle_gpu"))
    assert spans == [(27, 40), (67, 80)]
    assert len({a["id"] for a in of_type(res, "idle_gpu")}) == 2


def test_idle_gpu_without_billing_still_alerts_with_zero_impact():
    (a,) = of_type(build_anomalies([], [], _util("gpu-x", 12)), "idle_gpu")
    assert a["impact_usd"] == "0.00"


def _runaway_events(slot_tokens, customer="c-1"):
    base = [{"day": 1 + h // 10, "hour": h % 10, "customer": customer, "feature": "f", "task": "code", "model": "model-large",
             "input_tokens": 1000, "output_tokens": 0, "retries": 0, "latency_ms": 1} for h in range(60)]
    base.append({"day": 20, "hour": 5, "customer": customer, "feature": "f", "task": "code", "model": "model-large",
                 "input_tokens": slot_tokens, "output_tokens": 0, "retries": 0, "latency_ms": 1})
    return base


@pytest.mark.parametrize("tokens,severity,multiple", [(49_000, "warning", "49.0"), (50_000, "critical", "50.0")])
def test_token_runaway_severity_boundary_at_50x_median(tokens, severity, multiple):
    (a,) = of_type(build_anomalies([], _runaway_events(tokens), []), "token_runaway")
    assert (a["severity"], a["details"]["peak_multiple"]) == (severity, multiple)
    cost = D(tokens) * D("5.00") / 1_000_000  # model-large input price; 50k tokens -> waste exactly $0.245
    assert d(a["impact_usd"]) == (cost * (1 - D(1000) / D(tokens))).quantize(CENT, ROUND_HALF_UP)


def test_token_runaways_on_different_days_are_separate_alerts():
    ev = _runaway_events(50_000) + [dict(e, day=30) for e in _runaway_events(50_000)[-1:]]
    days = sorted(a["first_day"] for a in of_type(build_anomalies([], ev, []), "token_runaway"))
    assert days == [20, 30]


@pytest.mark.parametrize("untagged,total,expected", [(4, 100, None), (5, 100, "info"), (9, 100, "info"),
                                                     (10, 100, "warning"), (24, 100, "warning"), (25, 100, "critical")])
def test_untagged_severity_boundaries(untagged, total, expected):
    billing = [_bill("svc", i, 10.0, team=None if i <= untagged else "t") for i in range(1, total + 1)]
    alerts = of_type(build_anomalies(billing, [], []), "untagged_spend")
    assert [a["severity"] for a in alerts] == ([expected] if expected else [])


# ---------------------------------------------------------------- edge cases
def test_empty_inputs_yield_a_valid_empty_report():
    res = build_anomalies([], [], [])
    assert res["alerts"] == []
    assert res["summary"] == {"total": 0, "by_severity": {"critical": 0, "warning": 0, "info": 0},
                              "by_type": {t: 0 for t in TYPES}, "estimated_waste_usd": "0.00", "unattributed_usd": "0.00",
                              "ongoing_monthly_waste_usd": "0.00", "ended_monthly_run_rate_usd": "0.00"}


def test_shared_only_billing_does_not_divide_by_zero():
    assert build_anomalies([_bill("gpu", 1, 100.0, team="shared", resource="gpu")], [], [])["alerts"] == []


def test_decimal_costs_from_postgres_are_accepted():
    billing = [dict(l, cost=D(str(l["cost"]))) for l in _spike_billing({"svc": 250.0})]
    assert [a["entity"] for a in of_type(build_anomalies(billing, [], []), "cost_spike")] == ["svc"]


def test_idle_impact_is_never_negative_for_a_flagged_day_above_the_reference():
    # Day 17 is flagged (7-day mean 0.093 < 0.10) although its own utilisation, 0.65, exceeds the 0.60 reference:
    # its contribution must clamp to zero instead of subtracting from the run's total.
    util = [{"day": i, "node": "gpu-x", "util": 0.6} for i in range(1, 11)] + \
           [{"day": i, "node": "gpu-x", "util": 0.0} for i in range(11, 17)] + [{"day": 17, "node": "gpu-x", "util": 0.65}]
    billing = [_bill("gpu-x", day, 100.0, team="shared", resource="gpu") for day in range(1, 18)]
    (a,) = of_type(build_anomalies(billing, [], util), "idle_gpu")
    assert (a["first_day"], a["last_day"], a["details"]["flagged_days"]) == (16, 17, 2)
    assert a["impact_usd"] == "100.00"  # day 16 contributes 100 x (1 - 0/0.6); day 17 contributes 0, not -8.33
