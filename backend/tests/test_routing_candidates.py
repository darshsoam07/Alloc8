"""POST /v1/route/recommend returns the full evaluated candidate matrix next to the legacy fields.
The legacy fields must stay exactly as they were; the matrix must agree with the recommendation."""
import itertools
from decimal import Decimal as D

import pytest
from fastapi.testclient import TestClient

from app.cost import request_cost
from app.main import app
from app.pricing import P95_MS, PRICING, QUALITY
from app.routing import recommend

LEGACY_KEYS = {"recommendation", "runner_up", "est_cost_per_request", "current_cost_per_request",
               "est_savings_pct", "quality_risk", "simulated", "reason"}
CANDIDATE_KEYS = {"model", "quality", "p95_ms", "est_cost_per_request", "est_savings_pct", "quality_risk",
                  "meets_quality", "meets_latency", "qualifies", "is_recommended", "is_current", "rank"}
PLANTED = dict(task="classification", quality_floor=0.9, latency_ms=5000, avg_in=900, avg_out=300, current_model="model-large")


def cands(r):
    return {c["model"]: c for c in r["candidates"]}


# ------------------------------------------------------------ backwards compatibility
def test_legacy_fields_are_unchanged_for_the_planted_case():
    r = recommend(**PLANTED)
    assert {k: r[k] for k in LEGACY_KEYS} == {
        "recommendation": "model-small", "runner_up": "model-mid", "est_cost_per_request": "0.000315",
        "current_cost_per_request": "0.0105", "est_savings_pct": pytest.approx(97.0), "quality_risk": 0.02,
        "simulated": True, "reason": "cheapest of 3 models meeting quality>=0.9 and p95<=5000ms"}
    assert set(r) == LEGACY_KEYS | {"candidates"}  # additive only


def test_no_qualifying_model_keeps_legacy_shape_plus_candidates():
    r = recommend("code", 0.9, 5000, 900, 300, "model-large")
    assert r["recommendation"] is None and r["reason"] == "no model meets the quality floor and latency target"
    assert set(r) == {"recommendation", "reason", "candidates"}  # still no runner_up/savings keys, as before
    assert len(r["candidates"]) == 3
    assert all(not c["qualifies"] and not c["is_recommended"] and c["rank"] is None for c in r["candidates"])


# ------------------------------------------------------------ matrix contents
def test_matrix_lists_every_model_in_pricing_order_with_exact_keys():
    r = recommend(**PLANTED)
    assert [c["model"] for c in r["candidates"]] == list(PRICING)
    for c in r["candidates"]:
        assert set(c) == CANDIDATE_KEYS
        assert c["quality"] == QUALITY["classification"][c["model"]] and c["p95_ms"] == P95_MS[c["model"]]
        assert c["est_cost_per_request"] == str(request_cost(c["model"], 900, 300))


def test_flags_ranks_and_markers():
    r = recommend(**PLANTED)
    c = cands(r)
    assert [m for m in c if c[m]["is_recommended"]] == ["model-small"]
    assert [m for m in c if c[m]["is_current"]] == ["model-large"]
    assert {m: c[m]["rank"] for m in c} == {"model-small": 1, "model-mid": 2, "model-large": 3}
    assert all(x["qualifies"] == (x["meets_quality"] and x["meets_latency"]) for x in c.values())


def test_candidate_numbers_agree_with_the_top_level_recommendation():
    r = recommend(**PLANTED)
    c = cands(r)
    pick = c[r["recommendation"]]
    assert pick["est_cost_per_request"] == r["est_cost_per_request"]
    assert pick["est_savings_pct"] == r["est_savings_pct"] and pick["quality_risk"] == r["quality_risk"]
    assert c["model-large"]["est_cost_per_request"] == r["current_cost_per_request"]
    assert c["model-large"]["est_savings_pct"] == 0.0 and c["model-large"]["quality_risk"] == 0.0


def test_constraint_boundaries_are_inclusive_and_flags_are_independent():
    r = recommend("extraction", 0.90, 1400, 900, 300, "model-large")  # mid sits exactly on both limits
    c = cands(r)
    assert (c["model-small"]["meets_quality"], c["model-small"]["meets_latency"]) == (False, True)
    assert (c["model-mid"]["meets_quality"], c["model-mid"]["meets_latency"], c["model-mid"]["qualifies"]) == (True, True, True)
    assert (c["model-large"]["meets_quality"], c["model-large"]["meets_latency"]) == (True, False)
    assert r["recommendation"] == "model-mid" and r["runner_up"] is None


@pytest.mark.parametrize("floor", [0.0, 0.5, 1.0])
def test_matrix_always_contains_every_model_whatever_the_constraints(floor):
    assert len(recommend("summarization", floor, 100, 10, 10, "model-mid")["candidates"]) == 3


def test_zero_token_request_does_not_break_and_ranks_follow_the_recommendation():
    r = recommend("classification", 0.9, 5000, 0, 0, "model-large")
    assert all(c["est_savings_pct"] == 0.0 for c in r["candidates"])
    assert cands(r)[r["recommendation"]]["rank"] == 1


# ------------------------------------------------------------ the matrix is the recommendation's oracle
GRID = list(itertools.product(QUALITY, [0.0, 0.45, 0.7, 0.88, 0.9, 0.93, 0.95, 1.0], [100, 600, 1400, 3200, 5000], PRICING))


@pytest.mark.parametrize("task,floor,latency,current", GRID)
def test_recommendation_is_always_the_cheapest_qualifying_candidate(task, floor, latency, current):
    r = recommend(task, floor, latency, 900, 300, current)
    ranked = sorted((c for c in r["candidates"] if c["qualifies"]), key=lambda c: c["rank"])
    assert [c["rank"] for c in ranked] == list(range(1, len(ranked) + 1))
    assert [D(c["est_cost_per_request"]) for c in ranked] == sorted(D(c["est_cost_per_request"]) for c in ranked)
    assert r["recommendation"] == (ranked[0]["model"] if ranked else None)
    if ranked:
        assert r["runner_up"] == (ranked[1]["model"] if len(ranked) > 1 else None)
        assert [c["model"] for c in r["candidates"] if c["is_recommended"]] == [r["recommendation"]]


# ------------------------------------------------------------ HTTP
def test_endpoint_returns_the_matrix_and_still_validates():
    c = TestClient(app)
    ok = c.post("/v1/route/recommend", json=PLANTED)
    assert ok.status_code == 200
    body = ok.json()
    assert body["recommendation"] == "model-small" and len(body["candidates"]) == 3
    assert set(body["candidates"][0]) == CANDIDATE_KEYS
    assert c.post("/v1/route/recommend", json={**PLANTED, "quality_floor": 1.5}).status_code == 422


def test_rank_and_recommendation_follow_cost_not_listing_order(monkeypatch):
    # pricing.py prices are editable placeholders. Reprice model-small as the most expensive so that cost order
    # (mid, large, small) differs from listing order (small, mid, large).
    monkeypatch.setitem(PRICING, "model-small", (D("50"), D("200")))
    r = recommend("classification", 0.9, 5000, 900, 300, "model-large")
    assert [c["model"] for c in r["candidates"]] == ["model-small", "model-mid", "model-large"]  # listing order is fixed
    assert {c["model"]: c["rank"] for c in r["candidates"]} == {"model-mid": 1, "model-large": 2, "model-small": 3}
    assert (r["recommendation"], r["runner_up"]) == ("model-mid", "model-large")
    assert [c["model"] for c in r["candidates"] if c["is_recommended"]] == ["model-mid"]
