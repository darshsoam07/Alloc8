# Alloc8 (core backend scaffold)
Deterministic synthetic FOCUS-style billing + AI request events, allocation (tagged / unallocated / shared GPU),
Decimal cost per request, unit economics, anomaly detectors, and a shadow-mode routing advisor.

    cd backend && pip install -r requirements.txt && python -m pytest -q
    uvicorn app.main:app --reload     # /docs for OpenAPI
    docker compose up                 # api + TimescaleDB (schema managed by Alembic)

Endpoints: GET /healthz, /v1/costs?group_by=team|service|day, /v1/unit-economics?by=customer|feature|model,
/v1/anomalies, POST /v1/route/recommend.
`/v1/anomalies` turns the detector hits into alerts with a severity, an estimated dollar impact (method stated per alert),
details and a remediation, plus summary counts. Impact figures are estimates; untagged spend is reported as
`unattributed_spend`, not waste. Thresholds and the assumed healthy GPU utilisation are constants in `app/anomalies.py`.
`/v1/route/recommend` also returns `candidates`: every model with its quality, p95, cost, savings vs the current model,
constraint flags and cost rank, so a UI can plot the full trade-off without recomputing anything.

## Honest limits
- Default store is in-memory; set ALLOC8_STORE=postgres for TimescaleDB. Alembic (`backend/alembic/`) is the single source of truth for the schema.
- Prices and quality scores are placeholders; routing savings are **simulated**.
- Detectors are scored against labels the generator planted (`ground_truth/labels.json`, read only by tests).
  Add your own held-out anomaly to check they generalize.
- Not built yet: OTLP ingest, budgets/forecasting, UI (3D/scroll), Kubernetes, Terraform cost check.
