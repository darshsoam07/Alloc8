from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.ops import METRICS
from app.pricing import PRICING
from app.storage.base import Store
from app.storage.deps import get_store

ingest_router = APIRouter(prefix="/v1/ingest", tags=["ingestion"])
CENT = Decimal("0.01")


class FocusBillingRowIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    source: str = Field(default="focus-upload", min_length=1, max_length=64)
    source_row_key: str = Field(..., min_length=1, max_length=160)
    day: int = Field(..., ge=1, le=3660)
    charge_date: date
    service: str = Field(..., min_length=1, max_length=64)
    resource: str = Field(..., min_length=1, max_length=128)
    team: str = Field(default="", max_length=64)
    billed_cost: Decimal

    @field_validator("billed_cost", mode="before")
    @classmethod
    def parse_decimal_cost(cls, v: object) -> Decimal:
        if isinstance(v, float):
            raise ValueError("Pass billed_cost as a Decimal string (e.g. '42.50'), not binary float")
        try:
            dec = Decimal(str(v))
        except (InvalidOperation, ValueError) as exc:
            raise ValueError("billed_cost must be a valid non-negative Decimal") from exc
        if dec < Decimal("0"):
            raise ValueError("billed_cost cannot be negative")
        return dec.quantize(CENT, rounding=ROUND_HALF_UP)


class BillingIngestBatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rows: Annotated[list[FocusBillingRowIn], Field(min_length=1, max_length=1000)]


class OtelAiEventRowIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    source: str = Field(default="otel-genai", min_length=1, max_length=64)
    event_key: str = Field(..., min_length=1, max_length=160)
    ts: datetime
    day: int = Field(..., ge=1, le=3660)
    hour: int = Field(..., ge=0, le=23)
    customer: str = Field(..., min_length=1, max_length=64)
    feature: str = Field(..., min_length=1, max_length=64)
    task: str = Field(..., min_length=1, max_length=64)
    model: str = Field(..., min_length=1, max_length=64)
    input_tokens: int = Field(..., ge=0, le=2_000_000)
    output_tokens: int = Field(..., ge=0, le=2_000_000)
    cached_tokens: int = Field(default=0, ge=0, le=2_000_000)
    retries: int = Field(default=0, ge=0, le=20)
    latency_ms: int = Field(..., ge=1, le=600_000)

    @field_validator("ts")
    @classmethod
    def ensure_tz_aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            return v.replace(tzinfo=timezone.utc)
        return v.astimezone(timezone.utc)

    @field_validator("model")
    @classmethod
    def validate_known_model(cls, v: str) -> str:
        if v not in PRICING:
            allowed = ", ".join(sorted(PRICING.keys()))
            raise ValueError(f"Unknown model '{v}'. Supported models: {allowed}")
        return v


class EventIngestBatchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    events: Annotated[list[OtelAiEventRowIn], Field(min_length=1, max_length=1000)]


class IngestAckOut(BaseModel):
    stream: str
    received: int
    inserted: int
    duplicates_skipped: int
    store_backend: str


@ingest_router.post("/billing", response_model=IngestAckOut)
def ingest_billing_endpoint(
    payload: BillingIngestBatchIn,
    store: Store = Depends(get_store),
) -> IngestAckOut:
    normalized = [
        {
            "source": r.source,
            "source_row_key": r.source_row_key,
            "day": r.day,
            "date": r.charge_date.isoformat(),
            "service": r.service,
            "resource": r.resource,
            "team": r.team,
            "cost": r.billed_cost,
        }
        for r in payload.rows
    ]
    result = store.ingest_billing(normalized)
    METRICS.record_ingest("billing", result["inserted"], result["duplicates_skipped"])
    backend_name = "postgres" if store.__class__.__name__.lower().startswith("postgres") else "memory"
    return IngestAckOut(
        stream="billing",
        received=result["received"],
        inserted=result["inserted"],
        duplicates_skipped=result["duplicates_skipped"],
        store_backend=backend_name,
    )


@ingest_router.post("/events", response_model=IngestAckOut)
def ingest_events_endpoint(
    payload: EventIngestBatchIn,
    store: Store = Depends(get_store),
) -> IngestAckOut:
    normalized = [
        {
            "source": e.source,
            "event_key": e.event_key,
            "ts": e.ts,
            "day": e.day,
            "hour": e.hour,
            "customer": e.customer,
            "feature": e.feature,
            "task": e.task,
            "model": e.model,
            "input_tokens": e.input_tokens,
            "output_tokens": e.output_tokens,
            "cached_tokens": e.cached_tokens,
            "retries": e.retries,
            "latency_ms": e.latency_ms,
        }
        for e in payload.events
    ]
    result = store.ingest_events(normalized)
    METRICS.record_ingest("events", result["inserted"], result["duplicates_skipped"])
    backend_name = "postgres" if store.__class__.__name__.lower().startswith("postgres") else "memory"
    return IngestAckOut(
        stream="events",
        received=result["received"],
        inserted=result["inserted"],
        duplicates_skipped=result["duplicates_skipped"],
        store_backend=backend_name,
    )
