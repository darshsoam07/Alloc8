import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { recommend } from "../api";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { requestErrorMessage } from "../lib/errors";
import { toRouteInput, validateAdvisorForm, type AdvisorErrors, type AdvisorForm } from "./advisorForm";

export function ModelAdvisor() {
  const [f, setF] = useState<AdvisorForm>({
    task: "classification",
    quality_floor: "0.9",
    latency_ms: "5000",
    avg_in: "900",
    avg_out: "300",
    current_model: "model-large",
  });
  const [fieldErrors, setFieldErrors] = useState<AdvisorErrors>({});
  const m = useMutation({ mutationFn: recommend });
  const r = m.data;

  const updateField = <K extends keyof AdvisorForm>(field: K, value: AdvisorForm[K]) => {
    setF((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    m.reset();
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (m.isPending) return;
    const errors = validateAdvisorForm(f);
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      m.reset();
      return;
    }
    m.mutate(toRouteInput(f));
  };

  return (
    <Page
      title="Model advisor"
      sub="Cheapest model meeting the quality floor and latency target. Shadow mode only; savings are simulated."
    >
      <Demo />
      <form className="advisor-form" noValidate onSubmit={submit}>
        <label>
          Task
          <select
            className="control-input"
            value={f.task}
            disabled={m.isPending}
            onChange={(e) => updateField("task", e.target.value)}
          >
            {["classification", "extraction", "summarization", "code"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>

        <label>
          Current model
          <select
            className="control-input"
            value={f.current_model}
            disabled={m.isPending}
            onChange={(e) => updateField("current_model", e.target.value)}
          >
            {["model-small", "model-mid", "model-large"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>

        <label htmlFor="quality-floor">
          Quality floor
          <input
            id="quality-floor"
            className="control-input"
            type="number"
            step="0.01"
            min="0"
            max="1"
            required
            disabled={m.isPending}
            value={f.quality_floor}
            aria-invalid={Boolean(fieldErrors.quality_floor)}
            aria-describedby={`quality-floor-hint${fieldErrors.quality_floor ? " quality-floor-error" : ""}`}
            onChange={(e) => updateField("quality_floor", e.target.value)}
          />
          <small id="quality-floor-hint" className="field-hint">
            From 0 to 1 in increments of 0.01.
          </small>
          {fieldErrors.quality_floor && (
            <small id="quality-floor-error" className="field-error" role="alert">
              {fieldErrors.quality_floor}
            </small>
          )}
        </label>

        <label htmlFor="latency-ms">
          Latency p95 (ms)
          <input
            id="latency-ms"
            className="control-input"
            type="number"
            min="1"
            max={Number.MAX_SAFE_INTEGER}
            step="1"
            required
            disabled={m.isPending}
            value={f.latency_ms}
            aria-invalid={Boolean(fieldErrors.latency_ms)}
            aria-describedby={`latency-ms-hint${fieldErrors.latency_ms ? " latency-ms-error" : ""}`}
            onChange={(e) => updateField("latency_ms", e.target.value)}
          />
          <small id="latency-ms-hint" className="field-hint">
            Positive whole milliseconds.
          </small>
          {fieldErrors.latency_ms && (
            <small id="latency-ms-error" className="field-error" role="alert">
              {fieldErrors.latency_ms}
            </small>
          )}
        </label>

        <label htmlFor="avg-input-tokens">
          Avg input tokens
          <input
            id="avg-input-tokens"
            className="control-input"
            type="number"
            min="1"
            max={Number.MAX_SAFE_INTEGER}
            step="1"
            required
            disabled={m.isPending}
            value={f.avg_in}
            aria-invalid={Boolean(fieldErrors.avg_in)}
            aria-describedby={`avg-input-hint${fieldErrors.avg_in ? " avg-input-error" : ""}`}
            onChange={(e) => updateField("avg_in", e.target.value)}
          />
          <small id="avg-input-hint" className="field-hint">
            Positive whole tokens.
          </small>
          {fieldErrors.avg_in && (
            <small id="avg-input-error" className="field-error" role="alert">
              {fieldErrors.avg_in}
            </small>
          )}
        </label>

        <label htmlFor="avg-output-tokens">
          Avg output tokens
          <input
            id="avg-output-tokens"
            className="control-input"
            type="number"
            min="1"
            max={Number.MAX_SAFE_INTEGER}
            step="1"
            required
            disabled={m.isPending}
            value={f.avg_out}
            aria-invalid={Boolean(fieldErrors.avg_out)}
            aria-describedby={`avg-output-hint${fieldErrors.avg_out ? " avg-output-error" : ""}`}
            onChange={(e) => updateField("avg_out", e.target.value)}
          />
          <small id="avg-output-hint" className="field-hint">
            Positive whole tokens.
          </small>
          {fieldErrors.avg_out && (
            <small id="avg-output-error" className="field-error" role="alert">
              {fieldErrors.avg_out}
            </small>
          )}
        </label>

        <button type="submit" className="btn-primary" disabled={m.isPending}>
          {m.isPending ? "Evaluating" : "Recommend"}
        </button>
      </form>

      {m.error && (
        <div className="state err mt-6" role="alert">
          <p>{requestErrorMessage(m.error)} Your inputs are preserved.</p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => m.mutate(toRouteInput(f))}
            disabled={m.isPending}
          >
            Retry
          </button>
        </div>
      )}

      {r && (
        <div className="mt-6 flex flex-col gap-6" aria-live="polite">
          <div className="panel p-5 max-w-[820px]">
            {r.recommendation ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <strong className="mono-num text-xl text-ink">{r.recommendation}</strong>
                  <span className="badge badge-accent">Recommended</span>
                  <span className="text-sm text-muted">Runner-up: {r.runner_up ?? "none"}</span>
                </div>
                <p className="mono-num text-sm text-ink-secondary mt-3 mb-0">
                  Est. cost / request: ${r.est_cost_per_request} (current: ${r.current_cost_per_request})
                </p>
                <p className="mono-num text-sm text-accent-ink mt-1 mb-0">
                  Simulated savings: {r.est_savings_pct?.toFixed(1)}% (quality risk: {r.quality_risk})
                </p>
                <p className="text-xs text-muted mt-3 mb-0">
                  {r.reason}. {r.simulated && "Simulated from a mock evaluation matrix."}
                </p>
              </>
            ) : (
              <p className="m-0 text-sm text-warn">No model qualifies: {r.reason}.</p>
            )}
          </div>

          {r.candidates && r.candidates.length > 0 && (
            <div className="table-scroll max-w-[820px]" role="region" aria-label="Evaluated candidates" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Quality</th>
                    <th className="num">p95 (ms)</th>
                    <th className="num">Cost / req</th>
                    <th className="num">Savings</th>
                    <th className="num">Rank</th>
                    <th>Constraints</th>
                  </tr>
                </thead>
                <tbody>
                  {r.candidates.map((c) => (
                    <tr key={c.model}>
                      <td className="mono-num text-ink">{c.model}</td>
                      <td className="num text-ink-secondary">{c.quality.toFixed(2)}</td>
                      <td className="num text-ink-secondary">{c.p95_ms}</td>
                      <td className="num text-ink">${c.est_cost_per_request}</td>
                      <td className={`num ${c.est_savings_pct > 0 ? "text-accent-ink" : "text-muted"}`}>
                        {c.est_savings_pct.toFixed(1)}%
                      </td>
                      <td className="num text-ink">{c.rank ? `#${c.rank}` : "n/a"}</td>
                      <td>
                        <span className={`badge ${c.qualifies ? "badge-accent" : "badge-crit"}`}>
                          {c.qualifies ? "Qualifies" : !c.meets_quality ? "Low quality" : "Too slow"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
