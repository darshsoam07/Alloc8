import json, os, tempfile
from decimal import Decimal as D
from app.allocation import allocate
from app.cost import request_cost
from app.detectors import cost_spikes, idle_gpus, token_runaways, untagged_pct
from app.generator import generate
from app.routing import recommend

def test_cost_exact():
    assert request_cost("model-small", 1000, 500) == D("0.00045")   # 1000*.15/1e6 + 500*.6/1e6
    assert request_cost("model-small", 1000, 500, retries=1) == D("0.00090")

def test_deterministic():
    assert generate(seed=1, days=5)[1] == generate(seed=1, days=5)[1]

def test_allocation_zero_leakage():
    b, e, _, _ = generate()
    alloc, _ = allocate(b, e)
    assert sum(alloc.values()) == sum(D(str(l["cost"])) for l in b)
    assert "unallocated" in alloc

def test_routing_planted_case():
    r = recommend("classification", 0.9, 5000, 900, 300, "model-large")
    assert r["recommendation"] == "model-small" and r["est_savings_pct"] >= 60 and r["simulated"]
    assert recommend("code", 0.9, 5000, 900, 300, "model-large")["recommendation"] is None

def test_detectors_vs_ground_truth():  # only eval tests may read labels
    with tempfile.TemporaryDirectory() as d:
        b, e, u, _ = generate(out_dir=d)
        lab = json.load(open(os.path.join(d, "ground_truth", "labels.json")))
    assert abs(untagged_pct(b) - lab["A3"]["untagged_pct"]) <= 1
    spikes = cost_spikes(b)
    assert {"service": "checkout-api", "day": 61} in spikes
    assert all(s["service"] == "checkout-api" for s in spikes)
    idle = idle_gpus(u)
    assert idle and all(i["node"] == "gpu-node-02" for i in idle)
    runs = token_runaways(e)
    assert {"customer": "c-017", "day": 75, "hour": 2} in runs
    assert all(r["customer"] == "c-017" for r in runs)

def test_api():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    assert c.get("/healthz").json() == {"ok": True}
    assert "unallocated" in c.get("/v1/costs").json()
    assert c.post("/v1/route/recommend", json={"task": "classification", "quality_floor": .9, "latency_ms": 5000,
           "avg_in": 900, "avg_out": 300, "current_model": "model-large"}).json()["recommendation"] == "model-small"

def test_route_recommend_validation():
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    valid = {"task": "classification", "quality_floor": .9, "latency_ms": 5000,
             "avg_in": 900, "avg_out": 300, "current_model": "model-large"}
    ok = c.post("/v1/route/recommend", json=valid)
    assert ok.status_code == 200
    assert ok.json()["recommendation"] == "model-small"

    bad_task = c.post("/v1/route/recommend", json={**valid, "task": "unknown-task"})
    assert bad_task.status_code == 422

    bad_model = c.post("/v1/route/recommend", json={**valid, "current_model": "unknown-model"})
    assert bad_model.status_code == 422
