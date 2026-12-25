from collections import defaultdict
from decimal import Decimal as D
from typing import Literal
from fastapi import Depends, FastAPI, Query
from pydantic import BaseModel, Field
from .allocation import allocate
from .anomalies import build_anomalies, simulate
from .cost import request_cost
from .ingest import ingest_router
from .ops import metrics_middleware, ops_router
from .routing import recommend
from .storage import Store
from .storage.deps import get_store

app = FastAPI(title="Alloc8")
app.middleware("http")(metrics_middleware)
app.include_router(ops_router)
app.include_router(ingest_router)

@app.get("/healthz")
def health(): return {"ok": True}

@app.get("/v1/costs")
def costs(group_by: Literal["team", "service", "day"] = "team", store: Store = Depends(get_store)):
    billing = store.billing()
    if group_by == "team":
        alloc, _ = allocate(billing, store.events())
        return {k: str(v) for k, v in alloc.items()}
    key = group_by  # validated by the Literal type above (422 otherwise)
    out = defaultdict(D)
    for l in billing: out[l[key]] += D(str(l["cost"]))
    return {str(k): str(v) for k, v in out.items()}

@app.get("/v1/anomalies/simulate")
def anomalies_simulate(alert_id: list[str] = Query(default=[]), store: Store = Depends(get_store)):
    return simulate(build_anomalies(store.billing(), store.events(), store.utilization()), alert_id)

@app.get("/v1/summary")
def summary(store: Store = Depends(get_store)):
    """Headline totals, so the UI never sums money itself. AI request cost is a separate measure from billed spend."""
    events = store.events()
    alloc, _ = allocate(store.billing(), events)
    ai = sum((request_cost(e["model"], e["input_tokens"], e["output_tokens"], 0, e["retries"]) for e in events), D(0))
    cents = D("0.01")
    return {"total_spend_usd": str(sum(alloc.values(), D(0)).quantize(cents)),
            "unallocated_usd": str(alloc.get("unallocated", D(0)).quantize(cents)),
            "ai_request_cost_usd": str(ai.quantize(cents)), "ai_requests": len(events),
            "ai_cost_per_request_usd": str((ai / len(events)).quantize(D("0.000001"))) if events else None}

@app.get("/v1/anomalies")
def anomalies(store: Store = Depends(get_store)):
    return build_anomalies(store.billing(), store.events(), store.utilization())

@app.get("/v1/unit-economics")
def unit_economics(by: Literal["customer", "feature", "model"] = "customer", store: Store = Depends(get_store)):
    spend, n = defaultdict(D), defaultdict(int)
    for e in store.events():
        spend[e[by]] += request_cost(e["model"], e["input_tokens"], e["output_tokens"], 0, e["retries"]); n[e[by]] += 1
    return {k: {"requests": n[k], "cost": str(spend[k].quantize(D("0.0001"))),
                "cost_per_request": str((spend[k] / n[k]).quantize(D("0.000001")))} for k in spend}

class RouteIn(BaseModel):
    task: Literal["classification", "extraction", "summarization", "code"]
    quality_floor: float = Field(ge=0, le=1)
    latency_ms: int = Field(gt=0, le=600_000)
    avg_in: int = Field(ge=0, le=1_000_000)
    avg_out: int = Field(ge=0, le=1_000_000)
    current_model: Literal["model-small", "model-mid", "model-large"]
    monthly_requests: int | None = Field(default=None, ge=1, le=1_000_000_000)

@app.post("/v1/route/recommend")
def route(b: RouteIn): return recommend(**b.model_dump())
