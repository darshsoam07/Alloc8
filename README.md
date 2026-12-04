# AIFinOps (core backend scaffold)
Deterministic synthetic FOCUS-style billing + AI request events, allocation (tagged / unallocated / shared GPU),
Decimal cost per request, unit economics, anomaly detectors, and a shadow-mode routing advisor.

    cd backend && pip install -r requirements.txt && python -m pytest -q
    uvicorn app.main:app --reload     # /docs for OpenAPI
    docker compose up                 # api + TimescaleDB (schema in db/schema.sql)

Endpoints: GET /healthz, /v1/costs?group_by=team|service|day, /v1/unit-economics?by=customer|feature|model,
POST /v1/route/recommend.

## Honest limits
- API uses an in-memory store; `db/schema.sql` is the target, not yet wired in.
- Prices and quality scores are placeholders; routing savings are **simulated**.
- Detectors are scored against labels the generator planted (`ground_truth/labels.json`, read only by tests).
  Add your own held-out anomaly to check they generalize.
- Not built yet: OTLP ingest, budgets/forecasting, UI (3D/scroll), Kubernetes, Terraform cost check.
