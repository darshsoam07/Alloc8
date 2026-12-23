export type Costs = Record<string, string>;
export type UnitRow = { requests: number; cost: string; cost_per_request: string };

export type RouteCandidate = {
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

export type Route = {
  recommendation: string | null;
  runner_up?: string | null;
  est_cost_per_request?: string;
  current_cost_per_request?: string;
  est_savings_pct?: number;
  quality_risk?: number;
  simulated?: boolean;
  reason: string;
  candidates?: RouteCandidate[];
};

export type RouteIn = {
  task: "classification" | "extraction" | "summarization" | "code" | string;
  quality_floor: number;
  latency_ms: number;
  avg_in: number;
  avg_out: number;
  current_model: "model-small" | "model-mid" | "model-large" | string;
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
};

export type AnomaliesResponse = {
  alerts: AnomalyAlert[];
  summary: {
    total: number;
    by_severity: Record<"critical" | "warning" | "info", number>;
    by_type: Record<"cost_spike" | "idle_gpu" | "token_runaway" | "untagged_spend", number>;
    estimated_waste_usd: string;
    unattributed_usd: string;
  };
};

export type TelemetrySource = "live" | "snapshot";
export type Sourced<T> = { data: T; source: TelemetrySource };

async function j<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export const getHealth = () => fetch("/healthz").then(j<{ ok: boolean }>);
export const getCosts = (g: string) => fetch(`/v1/costs?group_by=${g}`).then(j<Costs>);
export const getUnit = (by: string) => fetch(`/v1/unit-economics?by=${by}`).then(j<Record<string, UnitRow>>);
export const getAnomalies = () => fetch("/v1/anomalies").then(j<AnomaliesResponse>);
export const recommend = (b: RouteIn) =>
  fetch("/v1/route/recommend", {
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
