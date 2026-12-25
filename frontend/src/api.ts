import { SNAPSHOT_READINESS } from "./data/snapshots";

export type Costs = Record<string, string>;
export type UnitRow = { requests: number; cost: string; cost_per_request: string };

type Monthly = {
  est_monthly_cost_usd?: string | null;
  current_monthly_cost_usd?: string;
  est_monthly_savings_usd?: string | null;
};

export type RouteCandidate = Monthly & {
  model: string;
  quality: number;
  p95_ms: number;
  est_cost_per_request: string;
  est_savings_pct: number;
  quality_risk: number;
  meets_quality: boolean;
  meets_latency: boolean;
  qualifies: boolean;
  is_recommended: boolean;
  is_current: boolean;
  rank: number | null;
};
export type Candidate = RouteCandidate;

export type Route = Monthly & {
  recommendation: string | null;
  runner_up?: string | null;
  est_cost_per_request?: string;
  current_cost_per_request?: string;
  est_savings_pct?: number;
  quality_risk?: number;
  simulated?: boolean;
  reason: string;
  candidates: RouteCandidate[];
};

export type RouteIn = {
  task: "classification" | "extraction" | "summarization" | "code" | string;
  quality_floor: number;
  latency_ms: number;
  avg_in: number;
  avg_out: number;
  current_model: "model-small" | "model-mid" | "model-large" | string;
  monthly_requests?: number;
};

export type Summary = {
  total_spend_usd: string;
  unallocated_usd: string;
  ai_request_cost_usd: string;
  ai_requests: number;
  ai_cost_per_request_usd: string | null;
};

export type AnomalyAlert = {
  id: string;
  type: "cost_spike" | "idle_gpu" | "token_runaway" | "untagged_spend";
  severity: "critical" | "warning" | "info";
  title: string;
  entity: string;
  first_day: number;
  last_day: number;
  impact_usd: string;
  impact_kind: "estimated_waste" | "unattributed_spend";
  impact_basis: string;
  details: Record<string, unknown>;
  remediation: string;
  monthly_run_rate_usd?: string | null;
  monthly_run_rate_basis?: string | null;
};

export type AnomaliesResponse = {
  alerts: AnomalyAlert[];
  summary: {
    total: number;
    by_severity: Record<"critical" | "warning" | "info", number>;
    by_type: Record<"cost_spike" | "idle_gpu" | "token_runaway" | "untagged_spend", number>;
    estimated_waste_usd: string;
    unattributed_usd: string;
    ongoing_monthly_waste_usd?: string;
    ended_monthly_run_rate_usd?: string;
  };
};
export type Anomalies = AnomaliesResponse;

export type AnomaliesSimulation = {
  matched_ids: string[];
  unknown_ids: string[];
  estimated_waste_usd: string;
  unattributed_usd: string;
  ongoing_monthly_waste_usd: string;
  ended_monthly_run_rate_usd: string;
};

export type TelemetrySource = "live" | "snapshot";
export type Sourced<T> = { data: T; source: TelemetrySource };

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export const getHealth = () => fetch("/healthz").then(j<{ ok: boolean }>);
export const getSummary = () => fetch("/v1/summary").then(j<Summary>);
export const getCosts = (g: string) => fetch(`/v1/costs?group_by=${g}`).then(j<Costs>);
export const getUnit = (by: string) => fetch(`/v1/unit-economics?by=${by}`).then(j<Record<string, UnitRow>>);
export const getAnomalies = () => fetch("/v1/anomalies").then(j<AnomaliesResponse>);
export const simulateAnomalies = (alertIds: string[], signal?: AbortSignal) => {
  const params = new URLSearchParams();
  for (const id of alertIds) params.append("alert_id", id);
  const qs = params.toString();
  return fetch(`/v1/anomalies/simulate${qs ? `?${qs}` : ""}`, { signal }).then(j<AnomaliesSimulation>);
};
export const recommend = (b: RouteIn, signal?: AbortSignal) =>
  fetch("/v1/route/recommend", {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
  }).then(j<Route>);

export async function withFallback<T>(loader: () => Promise<T>, fallback: T): Promise<Sourced<T>> {
  try {
    const data = await loader();
    return { data, source: "live" };
  } catch {
    return { data: fallback, source: "snapshot" };
  }
}

export interface ReadinessStatus {
  ok: boolean;
  store_backend: "memory" | "postgres" | string;
  db_reachable: boolean;
  alembic_revision: string | null;
  alembic_expected_head: string;
  schema_at_head: boolean;
  row_counts: {
    billing: number;
    events: number;
    utilization: number;
  };
}

export interface BillingIngestRow {
  source: string;
  source_row_key: string;
  day: number;
  charge_date: string;
  service: string;
  resource: string;
  team: string;
  billed_cost: string;
}

export interface EventIngestRow {
  source: string;
  event_key: string;
  ts: string;
  day: number;
  hour: number;
  customer: string;
  feature: string;
  task: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  retries: number;
  latency_ms: number;
}

export interface IngestAck {
  stream: string;
  received: number;
  inserted: number;
  duplicates_skipped: number;
  store_backend: string;
}

export async function fetchReadiness() {
  return withFallback<ReadinessStatus>(async () => {
    const res = await fetch("/readyz");
    if (!res.ok) throw new Error(`Readiness probe returned ${res.status}`);
    return (await res.json()) as ReadinessStatus;
  }, SNAPSHOT_READINESS as unknown as ReadinessStatus);
}

export async function ingestBillingBatch(rows: BillingIngestRow[]): Promise<IngestAck> {
  const res = await fetch("/v1/ingest/billing", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rows }),
  });
  if (!res.ok) {
    throw new Error(`POST /v1/ingest/billing failed (${res.status})`);
  }
  return (await res.json()) as IngestAck;
}

export async function ingestEventsBatch(events: EventIngestRow[]): Promise<IngestAck> {
  const res = await fetch("/v1/ingest/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events }),
  });
  if (!res.ok) {
    throw new Error(`POST /v1/ingest/events failed (${res.status})`);
  }
  return (await res.json()) as IngestAck;
}
