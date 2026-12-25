from decimal import Decimal as D, ROUND_HALF_UP
from .cost import request_cost
from .pricing import QUALITY, P95_MS, PRICING

def _add_monthly(result, avg_in, avg_out, current_model, n):
    """Cents-rounded monthly figures. Savings subtract the rounded costs so the three always reconcile."""
    cents = lambda m: (request_cost(m, avg_in, avg_out) * n).quantize(D("0.01"), ROUND_HALF_UP)
    now = cents(current_model)
    def fields(m):
        est = None if m is None else cents(m)
        return {"est_monthly_cost_usd": None if est is None else str(est), "current_monthly_cost_usd": str(now),
                "est_monthly_savings_usd": None if est is None else str(now - est)}
    return {**result, **fields(result["recommendation"]),
            "candidates": [{**c, **fields(c["model"])} for c in result["candidates"]]}

def recommend(task, quality_floor, latency_ms, avg_in, avg_out, current_model, monthly_requests=None):
    result = _evaluate(task, quality_floor, latency_ms, avg_in, avg_out, current_model)
    return result if monthly_requests is None else _add_monthly(result, avg_in, avg_out, current_model, monthly_requests)

def _evaluate(task, quality_floor, latency_ms, avg_in, avg_out, current_model):
    """Cheapest model meeting quality floor and latency. Savings are SIMULATED (mock eval matrix).

    Besides the recommendation, every model is returned in `candidates` with its constraint flags, so a UI can
    plot the whole trade-off without recomputing any number. Candidates are listed in PRICING order; `rank` is the
    position among qualifying models by cost (1 = recommended) and is None for models that do not qualify."""
    cost_of = {m: request_cost(m, avg_in, avg_out) for m in PRICING}
    base = cost_of[current_model]
    meets_q = {m: QUALITY[task][m] >= quality_floor for m in PRICING}
    meets_l = {m: P95_MS[m] <= latency_ms for m in PRICING}
    ok = [m for m in PRICING if meets_q[m] and meets_l[m]]
    ranked = sorted(ok, key=lambda m: cost_of[m])
    pick = ranked[0] if ranked else None

    def savings(m): return float((1 - cost_of[m] / base) * 100) if base else 0.0
    def risk(m): return round(QUALITY[task][current_model] - QUALITY[task][m], 3)

    candidates = [{"model": m, "quality": QUALITY[task][m], "p95_ms": P95_MS[m],
                   "est_cost_per_request": str(cost_of[m]), "est_savings_pct": savings(m), "quality_risk": risk(m),
                   "meets_quality": meets_q[m], "meets_latency": meets_l[m], "qualifies": m in ok,
                   "is_recommended": m == pick, "is_current": m == current_model,
                   "rank": ranked.index(m) + 1 if m in ok else None} for m in PRICING]
    if not ranked:
        return {"recommendation": None, "reason": "no model meets the quality floor and latency target",
                "candidates": candidates}
    return {"recommendation": pick, "runner_up": ranked[1] if len(ranked) > 1 else None,
            "est_cost_per_request": str(cost_of[pick]), "current_cost_per_request": str(base),
            "est_savings_pct": savings(pick), "quality_risk": risk(pick),
            "simulated": True,
            "reason": f"cheapest of {len(ok)} models meeting quality>={quality_floor} and p95<={latency_ms}ms",
            "candidates": candidates}
