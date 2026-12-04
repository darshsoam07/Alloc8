import { useState, type FormEvent, type ReactNode } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useMutation, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { getCosts, getUnit, recommend, type Costs, type UnitRow, type RouteIn } from "./api";

const NAV_GROUPS = [
  { label: "Available", links: [["overview","Overview"],["ai-spend","AI spend"],["allocations","Allocations"],["model-advisor","Model advisor"]] },
  { label: "Planned", links: [["cloud-costs","Cloud costs"],["budgets","Budgets"],["anomalies","Anomalies"],["data-sources","Data sources"]] }
] as const;
const ml = (m: string) => parseFloat(m); // display scaling only, never a financial calculation
type AdvisorNumericField = "quality_floor" | "latency_ms" | "avg_in" | "avg_out";
type AdvisorForm = Omit<RouteIn, AdvisorNumericField> & Record<AdvisorNumericField, string>;
type AdvisorErrors = Partial<Record<AdvisorNumericField, string>>;

function validateAdvisorForm(form: AdvisorForm): AdvisorErrors {
  const errors: AdvisorErrors = {};
  const quality = Number(form.quality_floor);
  if (!form.quality_floor.trim() || !Number.isFinite(quality) || quality < 0 || quality > 1) {
    errors.quality_floor = "Enter a quality floor from 0 to 1.";
  } else if (Math.abs(quality * 100 - Math.round(quality * 100)) > 1e-8) {
    errors.quality_floor = "Use increments of 0.01.";
  }

  const integers: Array<[AdvisorNumericField, string, string]> = [
    ["latency_ms", form.latency_ms, "Enter a positive whole number of milliseconds."],
    ["avg_in", form.avg_in, "Enter a positive whole number of input tokens."],
    ["avg_out", form.avg_out, "Enter a positive whole number of output tokens."]
  ];
  for (const [field, raw, message] of integers) {
    const value = Number(raw);
    if (!raw.trim() || !Number.isSafeInteger(value) || value < 1) errors[field] = message;
  }
  return errors;
}

function toRouteInput(form: AdvisorForm): RouteIn {
  return {
    ...form,
    quality_floor: Number(form.quality_floor),
    latency_ms: Number(form.latency_ms),
    avg_in: Number(form.avg_in),
    avg_out: Number(form.avg_out)
  };
}

function requestErrorMessage(error: unknown): string {
  const status = error instanceof Error ? /^HTTP (\d+)$/.exec(error.message)?.[1] : undefined;
  if (status === "429") return "Too many requests. Wait a moment, then try again.";
  if (status && Number(status) >= 500) return "The backend could not complete the request. Try again shortly.";
  if (status) return "The backend rejected the request. Check the inputs and try again.";
  return "Could not reach the backend. Check that it is running, then try again.";
}

function Page({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return <main><h1>{title}</h1><p className="sub">{sub}</p>{children}</main>;
}
function Data<T>({ q, children }: { q: UseQueryResult<T>; children: (d: T) => ReactNode }) {
  if (q.isLoading) return <div className="skel" aria-busy="true" />;
  if (q.error) return <div className="state err" role="alert">
    <p>Unable to load this data. Check that the backend is running, then try again.</p>
    <button type="button" onClick={() => { void q.refetch(); }} disabled={q.isFetching}>{q.isFetching ? "Retrying…" : "Retry"}</button>
  </div>;
  return <>{q.data && Object.keys(q.data as object).length ? children(q.data) : <div className="state">No data returned.</div>}</>;
}
function CostTable({ data, label, flag }: { data: Costs; label: string; flag?: string }) {
  const rows = Object.entries(data).sort((a, b) => ml(b[1]) - ml(a[1])); const max = ml(rows[0][1]);
  return <div className="table-scroll" role="region" aria-label={`Costs by ${label}`} tabIndex={0}>
    <table><thead><tr><th>{label}</th><th className="num">Cost (USD)</th><th style={{width:"35%"}} aria-hidden /></tr></thead><tbody>
    {rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v}</td><td><div className={`bar${k === flag ? " crit" : ""}`} style={{ width: `${(ml(v) / max) * 100}%` }} /></td></tr>)}</tbody></table>
  </div>;
}
function UnitTable({ data, label }: { data: Record<string, UnitRow>; label: string }) {
  const rows = Object.entries(data).sort((a, b) => ml(b[1].cost) - ml(a[1].cost));
  return <div className="table-scroll" role="region" aria-label={`Unit economics by ${label}`} tabIndex={0}>
    <table><thead><tr><th>{label}</th><th className="num">Requests</th><th className="num">Cost (USD)</th><th className="num">Cost / request</th></tr></thead><tbody>
    {rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v.requests}</td><td className="num">{v.cost}</td><td className="num">{v.cost_per_request}</td></tr>)}</tbody></table>
  </div>;
}
const Demo = () => <div className="banner">Synthetic demo data from the backend's in-memory generator. Not real financial information.</div>;

function Overview() {
  const team = useQuery({ queryKey: ["c", "team"], queryFn: () => getCosts("team") });
  const cust = useQuery({ queryKey: ["u", "customer"], queryFn: () => getUnit("customer") });
  return <Page title="Overview" sub="Where spend lands, and what each request costs."><Demo />
    <h2>Allocated cost by team</h2><Data q={team}>{d => <CostTable data={d} label="Team" flag="unallocated" />}</Data>
    <h2>Unit economics by customer</h2><Data q={cust}>{d => <UnitTable data={d} label="Customer" />}</Data></Page>;
}
function AiSpend() {
  const [by, setBy] = useState("model"); const q = useQuery({ queryKey: ["u", by], queryFn: () => getUnit(by) });
  return <Page title="AI spend" sub="Request cost computed by the backend from versioned placeholder prices."><Demo />
    <label style={{display:"grid",gap:4,maxWidth:200,marginBottom:16}}>Group by<select value={by} onChange={e => setBy(e.target.value)}><option value="model">Model</option><option value="feature">Feature</option><option value="customer">Customer</option></select></label>
    <Data q={q}>{d => <UnitTable data={d} label={by} />}</Data></Page>;
}
function Allocations() {
  const q = useQuery({ queryKey: ["c", "team"], queryFn: () => getCosts("team") });
  return <Page title="Allocations" sub="Tagged cost direct, untagged cost in 'unallocated', shared GPU split by token share."><Demo />
    <Data q={q}>{d => <CostTable data={d} label="Team" flag="unallocated" />}</Data>
    <h2>Not yet available</h2><div className="state">Allocation rules, reconciliation status and source-line drilldown need backend endpoints (an explain endpoint exists in the design, not in the API).</div></Page>;
}
function Advisor() {
  const [f, setF] = useState<AdvisorForm>({ task: "classification", quality_floor: "0.9", latency_ms: "5000", avg_in: "900", avg_out: "300", current_model: "model-large" });
  const [fieldErrors, setFieldErrors] = useState<AdvisorErrors>({});
  const m = useMutation({ mutationFn: recommend }); const r = m.data;
  const updateField = <K extends keyof AdvisorForm>(field: K, value: AdvisorForm[K]) => {
    setF(current => ({ ...current, [field]: value }));
    setFieldErrors(current => ({ ...current, [field]: undefined }));
    m.reset();
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (m.isPending) return;
    const errors = validateAdvisorForm(f);
    setFieldErrors(errors);
    if (Object.keys(errors).length) { m.reset(); return; }
    m.mutate(toRouteInput(f));
  };
  return <Page title="Model advisor" sub="Cheapest model that meets the quality floor and latency target. Shadow mode only."><Demo />
    <form noValidate onSubmit={submit}>
      <label>Task<select value={f.task} disabled={m.isPending} onChange={e => updateField("task", e.target.value)}>{["classification","extraction","summarization","code"].map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Current model<select value={f.current_model} disabled={m.isPending} onChange={e => updateField("current_model", e.target.value)}>{["model-small","model-mid","model-large"].map(t => <option key={t}>{t}</option>)}</select></label>
      <label htmlFor="quality-floor">Quality floor
        <input id="quality-floor" type="number" step="0.01" min="0" max="1" required disabled={m.isPending} value={f.quality_floor} aria-invalid={Boolean(fieldErrors.quality_floor)} aria-describedby={`quality-floor-hint${fieldErrors.quality_floor ? " quality-floor-error" : ""}`} onChange={e => updateField("quality_floor", e.target.value)} />
        <small id="quality-floor-hint" className="field-hint">From 0 to 1, in increments of 0.01.</small>
        {fieldErrors.quality_floor && <small id="quality-floor-error" className="field-error" role="alert">{fieldErrors.quality_floor}</small>}
      </label>
      <label htmlFor="latency-ms">Latency p95 (ms)
        <input id="latency-ms" type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required disabled={m.isPending} value={f.latency_ms} aria-invalid={Boolean(fieldErrors.latency_ms)} aria-describedby={`latency-ms-hint${fieldErrors.latency_ms ? " latency-ms-error" : ""}`} onChange={e => updateField("latency_ms", e.target.value)} />
        <small id="latency-ms-hint" className="field-hint">Positive whole milliseconds.</small>
        {fieldErrors.latency_ms && <small id="latency-ms-error" className="field-error" role="alert">{fieldErrors.latency_ms}</small>}
      </label>
      <label htmlFor="avg-input-tokens">Avg input tokens
        <input id="avg-input-tokens" type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required disabled={m.isPending} value={f.avg_in} aria-invalid={Boolean(fieldErrors.avg_in)} aria-describedby={`avg-input-hint${fieldErrors.avg_in ? " avg-input-error" : ""}`} onChange={e => updateField("avg_in", e.target.value)} />
        <small id="avg-input-hint" className="field-hint">Positive whole tokens.</small>
        {fieldErrors.avg_in && <small id="avg-input-error" className="field-error" role="alert">{fieldErrors.avg_in}</small>}
      </label>
      <label htmlFor="avg-output-tokens">Avg output tokens
        <input id="avg-output-tokens" type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required disabled={m.isPending} value={f.avg_out} aria-invalid={Boolean(fieldErrors.avg_out)} aria-describedby={`avg-output-hint${fieldErrors.avg_out ? " avg-output-error" : ""}`} onChange={e => updateField("avg_out", e.target.value)} />
        <small id="avg-output-hint" className="field-hint">Positive whole tokens.</small>
        {fieldErrors.avg_out && <small id="avg-output-error" className="field-error" role="alert">{fieldErrors.avg_out}</small>}
      </label>
      <button type="submit" disabled={m.isPending}>{m.isPending ? "Evaluating…" : "Recommend"}</button></form>
    {m.error && <div className="state err" role="alert">
      <p>{requestErrorMessage(m.error)} Your inputs are preserved.</p>
      <button type="button" onClick={() => { m.mutate(toRouteInput(f)); }} disabled={m.isPending}>Retry</button>
    </div>}
    {r && <div className="result" aria-live="polite">{r.recommendation ? <>
      <strong>{r.recommendation}</strong> <span style={{color:"var(--slate)"}}>(runner-up: {r.runner_up ?? "none"})</span>
      <p className="num" style={{textAlign:"left"}}>Est. cost / request {r.est_cost_per_request} vs current {r.current_cost_per_request}<br />Savings {r.est_savings_pct?.toFixed(1)}% · quality risk {r.quality_risk}</p>
      <p className="sub">{r.reason}. {r.simulated && "Simulated from a mock evaluation matrix."}</p></> : <p>No model qualifies: {r.reason}.</p>}</div>}</Page>;
}
const Pending = ({ title, needs }: { title: string; needs: string }) =>
  <Page title={title} sub="Not implemented in the backend yet."><div className="state"><strong>Needs:</strong> {needs}. This page intentionally shows no numbers until that exists.</div></Page>;

export default function App() {
  const [navigationOpen, setNavigationOpen] = useState(false);
  return <div className="app"><nav className="side" aria-label="Primary">
    <div className="nav-header">
      <div className="brand">AI<span>FinOps</span></div>
      <button className="nav-toggle" type="button" aria-expanded={navigationOpen} aria-controls="primary-navigation" onClick={() => setNavigationOpen(open => !open)}>
        {navigationOpen ? "Close sections" : "Browse sections"}
      </button>
    </div>
    <div id="primary-navigation" className={`nav-content${navigationOpen ? " open" : ""}`}>
      {NAV_GROUPS.map(group => <div className="nav-group" role="group" aria-label={group.label} key={group.label}>
        <span className="nav-group-title">{group.label}</span>
        <div className="nav-links">{group.links.map(([p, l]) => <NavLink key={p} to={`/${p}`} onClick={() => setNavigationOpen(false)}>{l}</NavLink>)}</div>
      </div>)}
    </div>
  </nav>
    <Routes><Route path="/" element={<Navigate to="/overview" replace />} />
      <Route path="/overview" element={<Overview />} /><Route path="/ai-spend" element={<AiSpend />} />
      <Route path="/allocations" element={<Allocations />} /><Route path="/model-advisor" element={<Advisor />} />
      <Route path="/cloud-costs" element={<Pending title="Cloud costs" needs="a billing-by-service/account endpoint with dates and trends (only daily and per-service totals exist today)" />} />
      <Route path="/budgets" element={<Pending title="Budgets" needs="budget, threshold and forecast endpoints (not built)" />} />
      <Route path="/anomalies" element={<Pending title="Anomalies" needs="an endpoint exposing the detectors in app/detectors.py (they exist as code, not as API)" />} />
      <Route path="/data-sources" element={<Pending title="Data sources" needs="OTLP and billing ingestion with health/validation status (not built)" />} />
      <Route path="*" element={<Navigate to="/overview" replace />} /></Routes></div>;
}
