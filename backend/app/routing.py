from decimal import Decimal as D
from .cost import request_cost
from .pricing import QUALITY, P95_MS, PRICING

def recommend(task, quality_floor, latency_ms, avg_in, avg_out, current_model):
    """Cheapest model meeting quality floor and latency. Savings are SIMULATED (mock eval matrix)."""
    ok = [m for m in PRICING if QUALITY[task][m] >= quality_floor and P95_MS[m] <= latency_ms]
    if not ok:
        return {"recommendation": None, "reason": "no model meets the quality floor and latency target"}
    cost = {m: request_cost(m, avg_in, avg_out) for m in ok}
    ranked = sorted(ok, key=lambda m: cost[m])
    pick, base = ranked[0], request_cost(current_model, avg_in, avg_out)
    return {"recommendation": pick, "runner_up": ranked[1] if len(ranked) > 1 else None,
            "est_cost_per_request": str(cost[pick]), "current_cost_per_request": str(base),
            "est_savings_pct": float((1 - cost[pick] / base) * 100) if base else 0.0,
            "quality_risk": round(QUALITY[task][current_model] - QUALITY[task][pick], 3),
            "simulated": True,
            "reason": f"cheapest of {len(ok)} models meeting quality>={quality_floor} and p95<={latency_ms}ms"}
