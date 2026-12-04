export type Costs = Record<string, string>;
export type UnitRow = { requests: number; cost: string; cost_per_request: string };
export type Route = { recommendation: string | null; runner_up?: string | null; est_cost_per_request?: string;
  current_cost_per_request?: string; est_savings_pct?: number; quality_risk?: number; simulated?: boolean; reason: string };
export type RouteIn = { task: string; quality_floor: number; latency_ms: number; avg_in: number; avg_out: number; current_model: string };
async function j<T>(r: Response): Promise<T> { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<T>; }
export const getCosts = (g: string) => fetch(`/v1/costs?group_by=${g}`).then(j<Costs>);
export const getUnit = (by: string) => fetch(`/v1/unit-economics?by=${by}`).then(j<Record<string, UnitRow>>);
export const recommend = (b: RouteIn) => fetch("/v1/route/recommend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(j<Route>);
