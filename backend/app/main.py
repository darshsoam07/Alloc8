from collections import defaultdict
from decimal import Decimal as D
from fastapi import FastAPI
from pydantic import BaseModel
from .allocation import allocate
from .cost import request_cost
from .generator import generate
from .routing import recommend

app = FastAPI(title="AIFinOps")
# Scaffold uses an in-memory store behind this one call; swap for Postgres/Timescale (db/schema.sql).
BILLING, EVENTS, UTIL, _ = generate(events_per_day=300)

@app.get("/healthz")
def health(): return {"ok": True}

@app.get("/v1/costs")
def costs(group_by: str = "team"):
    if group_by == "team":
        alloc, _ = allocate(BILLING, EVENTS)
        return {k: str(v) for k, v in alloc.items()}
    key = {"service": "service", "day": "day"}.get(group_by)
    if not key: return {"error": "group_by must be team|service|day"}
    out = defaultdict(D)
    for l in BILLING: out[l[key]] += D(str(l["cost"]))
    return {str(k): str(v) for k, v in out.items()}

@app.get("/v1/unit-economics")
def unit_economics(by: str = "customer"):
    spend, n = defaultdict(D), defaultdict(int)
    for e in EVENTS:
        spend[e[by]] += request_cost(e["model"], e["input_tokens"], e["output_tokens"], 0, e["retries"]); n[e[by]] += 1
    return {k: {"requests": n[k], "cost": str(spend[k].quantize(D("0.0001"))),
                "cost_per_request": str((spend[k] / n[k]).quantize(D("0.000001")))} for k in spend}

class RouteIn(BaseModel):
    task: str; quality_floor: float; latency_ms: int; avg_in: int; avg_out: int; current_model: str

@app.post("/v1/route/recommend")
def route(b: RouteIn): return recommend(**b.model_dump())
