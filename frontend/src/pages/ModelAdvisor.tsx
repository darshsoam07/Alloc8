import { useEffect, useState, type FormEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { recommend, type Route, type RouteIn } from "../api";
import { ParetoChart } from "../components/charts/ParetoChart";
import { Counter } from "../components/motion/Counter";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { cn } from "../lib/cn";
import { requestErrorMessage } from "../lib/errors";
import { formatFigure } from "../lib/format";
import { toRouteInput, validateAdvisorForm, type AdvisorForm, type AdvisorNumericField } from "./advisorForm";

const DEBOUNCE_MS = 175;
const PRESETS = [["10k", 10_000], ["100k", 100_000], ["1M", 1_000_000], ["10M", 10_000_000]] as const;
/** Log slider: 0..100 covers 1k..100M requests, rounded to two significant figures. */
const volumeAt = (p: number) => Number((10 ** (3 + p / 20)).toPrecision(2));
const sliderAt = (n: number) => Math.round((Math.log10(n) - 3) * 20);

const NUMBERS: Array<{ field: AdvisorNumericField; id: string; label: string; hint: string; step: string; min: string; max?: string; range?: [number, number, number] }> = [
  { field: "quality_floor", id: "quality-floor", label: "Quality floor", hint: "From 0 to 1, in increments of 0.01.", step: "0.01", min: "0", max: "1", range: [0, 1, 0.01] },
  { field: "latency_ms", id: "latency-ms", label: "Latency p95 limit (ms)", hint: "Positive whole milliseconds.", step: "1", min: "1", range: [100, 5000, 100] },
  { field: "avg_in", id: "avg-input-tokens", label: "Avg input tokens", hint: "Positive whole tokens.", step: "1", min: "1" },
  { field: "avg_out", id: "avg-output-tokens", label: "Avg output tokens", hint: "Positive whole tokens.", step: "1", min: "1" }
];

/** A negative saving is shown as an added cost, without a double negative. */
function Saving({ label, value, prefix, suffix }: { label: string; value: string; prefix?: string; suffix?: string }) {
  const added = formatFigure(value).startsWith("-");
  return <div className="panel"><h2>{added ? "Added cost" : "Savings"} {label}</h2>
    <p className={cn("figure small", added && "warn")}><Counter value={value.replace(/^-/, "")} prefix={prefix} suffix={suffix} /></p></div>;
}

function Results({ r, floor, limit, stale }: { r: Route; floor: number; limit: number; stale: boolean }) {
  return <>
    <p className="note" role="status">{stale ? "Updating…" : r.recommendation ? `Recommended: ${r.recommendation}. Runner-up: ${r.runner_up ?? "none"}.` : `No model qualifies: ${r.reason}.`}</p>
    <div className={cn("stats figures", stale && "stale")}>
      {r.est_savings_pct !== undefined && <Saving label="per request" value={r.est_savings_pct.toFixed(1)} suffix="%" />}
      {r.est_monthly_savings_usd != null && <Saving label="per month" value={r.est_monthly_savings_usd} prefix="$" />}
      {r.current_monthly_cost_usd && <div className="panel"><h2>Current monthly cost</h2><p className="figure small"><Counter prefix="$" value={r.current_monthly_cost_usd} /></p></div>}
    </div>
    <div className={cn("panel", stale && "stale")} aria-busy={stale}><ParetoChart candidates={r.candidates} floor={floor} limit={limit} /></div>
    <div className={cn("table-scroll figures", stale && "stale")} role="region" aria-label="Candidate models" tabIndex={0}>
      <table><thead><tr><th>Model</th><th>Status</th><th className="num">Per request</th><th className="num">Monthly cost</th><th className="num">Monthly savings</th><th className="num">Quality risk</th></tr></thead>
        <tbody>{r.candidates.map(c => <tr key={c.model}><td>{c.model}{c.is_current ? " (current)" : ""}</td>
          <td>{c.is_recommended ? "Recommended" : c.qualifies ? "Qualifies" : [!c.meets_quality && "below quality floor", !c.meets_latency && "too slow"].filter(Boolean).join(", ")}</td>
          <td className="num">{formatFigure(c.est_cost_per_request, "$")}</td><td className="num">{c.est_monthly_cost_usd && formatFigure(c.est_monthly_cost_usd, "$")}</td>
          <td className="num">{c.est_monthly_savings_usd && formatFigure(c.est_monthly_savings_usd, "$")}{c.est_monthly_savings_usd?.startsWith("-") ? " added cost" : ""}</td>
          <td className="num">{c.quality_risk}</td></tr>)}</tbody></table>
    </div>
  </>;
}

export function ModelAdvisor() {
  const [f, setF] = useState<AdvisorForm>({ task: "classification", quality_floor: "0.9", latency_ms: "5000", avg_in: "900", avg_out: "300", current_model: "model-large" });
  const [volume, setVolume] = useState(100_000);
  const errors = validateAdvisorForm(f); const valid = !Object.keys(errors).length;
  const input: RouteIn | null = valid ? { ...toRouteInput(f), monthly_requests: volume } : null;
  const key = JSON.stringify(input);
  const [settled, setSettled] = useState(key);
  // Only valid inputs settle: while the form is invalid the last good request stays, and its figures are hidden.
  useEffect(() => { if (!valid) return; const t = setTimeout(() => setSettled(key), DEBOUNCE_MS); return () => clearTimeout(t); }, [key, valid]);
  // One cache entry per input, so a late response can only fill its own entry; superseded requests are aborted.
  const q = useQuery({ queryKey: ["route", settled], placeholderData: keepPreviousData, retry: false,
    queryFn: ({ signal }) => recommend(JSON.parse(settled) as RouteIn, signal) });
  const stale = !valid || key !== settled || q.isPlaceholderData;
  const set = <K extends keyof AdvisorForm>(k: K, v: AdvisorForm[K]) => setF(cur => ({ ...cur, [k]: v }));
  const submit = (e: FormEvent) => { e.preventDefault(); if (!valid) return; if (key !== settled) setSettled(key); else void q.refetch(); };

  return <Page title="Model advisor" sub="Cheapest model that meets the quality floor and latency limit."><Demo />
    <div className="advisor">
      <form noValidate onSubmit={submit} className="panel">
        <label>Task<select value={f.task} onChange={e => set("task", e.target.value)}>{["classification", "extraction", "summarization", "code"].map(t => <option key={t}>{t}</option>)}</select></label>
        <label>Current model<select value={f.current_model} onChange={e => set("current_model", e.target.value)}>{["model-small", "model-mid", "model-large"].map(t => <option key={t}>{t}</option>)}</select></label>
        {NUMBERS.map(n => <label key={n.field} htmlFor={n.id}>{n.label}
          <input id={n.id} type="number" step={n.step} min={n.min} max={n.max} required value={f[n.field]} aria-invalid={Boolean(errors[n.field])} aria-describedby={`${n.id}-hint${errors[n.field] ? ` ${n.id}-error` : ""}`} onChange={e => set(n.field, e.target.value)} />
          {n.range && <input type="range" min={n.range[0]} max={n.range[1]} step={n.range[2]} value={Number(f[n.field]) || n.range[0]} aria-label={`${n.label} slider`} onChange={e => set(n.field, e.target.value)} />}
          <small id={`${n.id}-hint`} className="field-hint">{n.hint}</small>
          {errors[n.field] && <small id={`${n.id}-error`} className="field-error" role="alert">{errors[n.field]}</small>}
        </label>)}
        <label htmlFor="volume">Monthly requests: {formatFigure(String(volume))}
          <input id="volume" type="range" min={0} max={100} value={sliderAt(volume)} aria-valuetext={`${volume} requests`} onChange={e => setVolume(volumeAt(Number(e.target.value)))} /></label>
        <div className="presets" role="group" aria-label="Monthly request presets">{PRESETS.map(([t, n]) =>
          <button type="button" key={t} className={cn("chip", volume === n && "on")} aria-pressed={volume === n} onClick={() => setVolume(n)}>{t}</button>)}</div>
        <button type="submit" disabled={!valid}>Recommend</button>
      </form>
      <div>
        {!valid && <p className="state err">Fix the highlighted inputs to see figures.</p>}
        {q.error && !stale && <div className="state err" role="alert"><p>{requestErrorMessage(q.error)} Your inputs are preserved.</p>
          <button type="button" onClick={() => { void q.refetch(); }}>Retry</button></div>}
        {q.isLoading && <div className="skel" aria-busy="true" />}
        {q.data && !(q.error && !stale) && <Results r={q.data} floor={(JSON.parse(settled) as RouteIn).quality_floor} limit={(JSON.parse(settled) as RouteIn).latency_ms} stale={stale} />}
        <p className="note"><strong>Quality risk</strong> is how much the mock quality score drops from your current model to that one; below zero means it scores higher.
          <strong> Shadow mode</strong> means nothing is re-routed: figures are simulated from a mock evaluation matrix and placeholder prices.</p>
      </div>
    </div>
  </Page>;
}
