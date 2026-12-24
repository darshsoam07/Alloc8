import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { gsap } from "gsap";
import { recommend, type Route, type RouteCandidate } from "../../api";
import { SNAPSHOT_ROUTE_DEFAULT } from "../../data/snapshots";

// Exact read-only mirror of backend/app/pricing.py strictly for offline snapshot fallback
const FALLBACK_PRICING: Record<string, [number, number]> = {
  "model-small": [0.15, 0.6],
  "model-mid": [1.0, 4.0],
  "model-large": [5.0, 20.0],
};
const FALLBACK_QUALITY: Record<string, Record<string, number>> = {
  classification: { "model-small": 0.93, "model-mid": 0.94, "model-large": 0.95 },
  extraction: { "model-small": 0.8, "model-mid": 0.9, "model-large": 0.93 },
  summarization: { "model-small": 0.7, "model-mid": 0.84, "model-large": 0.9 },
  code: { "model-small": 0.45, "model-mid": 0.7, "model-large": 0.88 },
};
const FALLBACK_P95: Record<string, number> = {
  "model-small": 600,
  "model-mid": 1400,
  "model-large": 3200,
};

function offlineRecommend(
  task: string,
  qualityFloor: number,
  latencyMs: number,
  avgIn: number,
  avgOut: number,
  currentModel: string
): Route {
  const models = Object.keys(FALLBACK_PRICING);
  const costOf: Record<string, number> = {};
  for (const m of models) {
    const [pIn, pOut] = FALLBACK_PRICING[m];
    costOf[m] = (avgIn * pIn + avgOut * pOut) / 1_000_000;
  }
  const base = costOf[currentModel];
  const ok = models.filter(
    (m) => FALLBACK_QUALITY[task][m] >= qualityFloor && FALLBACK_P95[m] <= latencyMs
  );
  const ranked = [...ok].sort((a, b) => costOf[a] - costOf[b]);
  const pick = ranked[0] ?? null;

  const candidates: RouteCandidate[] = models.map((m) => ({
    model: m,
    quality: FALLBACK_QUALITY[task][m],
    p95_ms: FALLBACK_P95[m],
    est_cost_per_request: costOf[m].toFixed(6).replace(/0+$/, "").replace(/\.$/, ""),
    est_savings_pct: base > 0 ? (1 - costOf[m] / base) * 100 : 0,
    quality_risk: Number((FALLBACK_QUALITY[task][currentModel] - FALLBACK_QUALITY[task][m]).toFixed(3)),
    meets_quality: FALLBACK_QUALITY[task][m] >= qualityFloor,
    meets_latency: FALLBACK_P95[m] <= latencyMs,
    qualifies: ok.includes(m),
    is_recommended: m === pick,
    is_current: m === currentModel,
    rank: ok.includes(m) ? ranked.indexOf(m) + 1 : null,
  }));

  if (!pick) {
    return {
      recommendation: null,
      reason: "no model meets the quality floor and latency target",
      candidates,
    };
  }
  return {
    recommendation: pick,
    runner_up: ranked[1] ?? null,
    est_cost_per_request: candidates.find((c) => c.model === pick)?.est_cost_per_request,
    current_cost_per_request: candidates.find((c) => c.model === currentModel)?.est_cost_per_request,
    est_savings_pct: candidates.find((c) => c.model === pick)?.est_savings_pct,
    quality_risk: candidates.find((c) => c.model === pick)?.quality_risk,
    simulated: true,
    reason: `cheapest of ${ok.length} models meeting quality>=${qualityFloor} and p95<=${latencyMs}ms`,
    candidates,
  };
}

// SVG coordinate frame
const W = 580;
const H = 340;
const PAD = { top: 28, right: 28, bottom: 44, left: 56 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

const X_MIN = 0;
const X_MAX = 3800;
const Y_MIN = 0.4;
const Y_MAX = 1.0;

const xPos = (ms: number) => PAD.left + ((Math.max(X_MIN, Math.min(X_MAX, ms)) - X_MIN) / (X_MAX - X_MIN)) * PLOT_W;
const yPos = (q: number) => PAD.top + ((Y_MAX - Math.max(Y_MIN, Math.min(Y_MAX, q))) / (Y_MAX - Y_MIN)) * PLOT_H;

export function ChapterRouting() {
  const [task, setTask] = useState<"classification" | "extraction" | "summarization" | "code">("classification");
  const [qualityFloor, setQualityFloor] = useState(0.9);
  const [latencyMs, setLatencyMs] = useState(5000);
  const [currentModel, setCurrentModel] = useState<"model-small" | "model-mid" | "model-large">("model-large");
  const [selectedModel, setSelectedModel] = useState<string>("model-small");

  const reticleRef = useRef<SVGGElement | null>(null);

  const routeQ = useQuery({
    queryKey: ["chapter-route", task, qualityFloor, latencyMs, currentModel],
    queryFn: async () => {
      try {
        const data = await recommend({
          task,
          quality_floor: qualityFloor,
          latency_ms: latencyMs,
          avg_in: 900,
          avg_out: 300,
          current_model: currentModel,
        });
        return { data, source: "live" as const };
      } catch {
        return {
          data: offlineRecommend(task, qualityFloor, latencyMs, 900, 300, currentModel),
          source: "snapshot" as const,
        };
      }
    },
    initialData: { data: SNAPSHOT_ROUTE_DEFAULT, source: "snapshot" as const },
  });

  const result = routeQ.data.data;
  const candidates = result.candidates ?? [];

  useEffect(() => {
    if (result.recommendation) {
      setSelectedModel(result.recommendation);
    } else if (candidates[0]) {
      setSelectedModel(candidates[0].model);
    }
  }, [result.recommendation, task, qualityFloor, latencyMs, currentModel]);

  const activeCandidate = useMemo<RouteCandidate | undefined>(
    () => candidates.find((c) => c.model === selectedModel) ?? candidates[0],
    [candidates, selectedModel]
  );

  // Snap technical reticle smoothly via GSAP
  useEffect(() => {
    if (!reticleRef.current || !activeCandidate) return;
    const tx = xPos(activeCandidate.p95_ms);
    const ty = yPos(activeCandidate.quality);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      gsap.set(reticleRef.current, { attr: { transform: `translate(${tx}, ${ty})` } });
    } else {
      gsap.to(reticleRef.current, {
        attr: { transform: `translate(${tx}, ${ty})` },
        duration: 0.42,
        ease: "power3.out",
      });
    }
  }, [activeCandidate]);

  const floorY = yPos(qualityFloor);
  const latX = xPos(latencyMs);

  return (
    <section
      id="chapter-routing"
      className="chapter-section"
      aria-labelledby="routing-heading"
      data-chapter="routing"
    >
      <div className="container-shell">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="chapter-index">Chapter 02</span>
            <h2 id="routing-heading" className="chapter-heading mt-2">
              Shadow-mode routing Pareto frontier
            </h2>
            <p className="chapter-sub">
              Every candidate returned by POST /v1/route/recommend is plotted directly with quality, p95 latency, cost rank, and constraint flags. No math is recomputed client-side.
            </p>
          </div>
          <span className="badge badge-warn self-start lg:self-auto">
            Simulated from mock eval matrix
          </span>
        </div>

        {/* Interactive controls bar */}
        <div className="mt-8 panel p-5 grid grid-cols-1 gap-5 md:grid-cols-4 items-end">
          <label className="grid gap-2 text-xs text-muted">
            Task
            <select
              className="control-input"
              value={task}
              onChange={(e) => setTask(e.target.value as typeof task)}
            >
              <option value="classification">classification</option>
              <option value="extraction">extraction</option>
              <option value="summarization">summarization</option>
              <option value="code">code</option>
            </select>
          </label>

          <label className="grid gap-2 text-xs text-muted">
            Current model
            <select
              className="control-input"
              value={currentModel}
              onChange={(e) => setCurrentModel(e.target.value as typeof currentModel)}
            >
              <option value="model-large">model-large</option>
              <option value="model-mid">model-mid</option>
              <option value="model-small">model-small</option>
            </select>
          </label>

          <label className="grid gap-2 text-xs text-muted">
            <span className="flex justify-between">
              <span>Quality floor</span>
              <span className="mono-num text-ink">{qualityFloor.toFixed(2)}</span>
            </span>
            <input
              type="range"
              min="0.45"
              max="0.96"
              step="0.01"
              value={qualityFloor}
              onChange={(e) => setQualityFloor(Number(e.target.value))}
              className="obsidian-range"
              aria-label="Quality floor"
            />
          </label>

          <label className="grid gap-2 text-xs text-muted">
            <span className="flex justify-between">
              <span>Latency target (p95)</span>
              <span className="mono-num text-ink">{latencyMs} ms</span>
            </span>
            <input
              type="range"
              min="500"
              max="5000"
              step="100"
              value={latencyMs}
              onChange={(e) => setLatencyMs(Number(e.target.value))}
              className="obsidian-range"
              aria-label="Latency target in milliseconds"
            />
          </label>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Interactive SVG Coordinate Stage */}
          <div className="lg:col-span-7 panel tech-frame p-4 min-w-0">
            <span className="corner-bracket tl" aria-hidden="true" />
            <span className="corner-bracket tr" aria-hidden="true" />
            <span className="corner-bracket bl" aria-hidden="true" />
            <span className="corner-bracket br" aria-hidden="true" />
            <div className="flex items-center justify-between gap-4 mb-3">
              <span className="text-xs text-muted">Quality vs p95 latency (900 in / 300 out tokens)</span>
              <span className="mono-num text-xs text-muted-mono">
                {routeQ.data.source === "live" ? "Live API" : "Offline fallback"}
              </span>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto block"
                role="img"
                aria-label="Model candidate trade-off scatter plot showing quality score against p95 latency"
              >
                {/* Qualifying quadrant tint */}
                <rect
                  x={PAD.left}
                  y={PAD.top}
                  width={Math.max(0, latX - PAD.left)}
                  height={Math.max(0, floorY - PAD.top)}
                  fill="#ECFDF5"
                />

                {/* Gridlines */}
                {[0.5, 0.6, 0.7, 0.8, 0.9, 1.0].map((q) => (
                  <g key={q}>
                    <line
                      x1={PAD.left}
                      x2={W - PAD.right}
                      y1={yPos(q)}
                      y2={yPos(q)}
                      stroke="#E2DFD7"
                      strokeWidth="1"
                    />
                    <text
                      x={PAD.left - 10}
                      y={yPos(q) + 4}
                      textAnchor="end"
                      fill="#78766E"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {q.toFixed(1)}
                    </text>
                  </g>
                ))}
                {[600, 1400, 2200, 3200].map((ms) => (
                  <g key={ms}>
                    <line
                      x1={xPos(ms)}
                      x2={xPos(ms)}
                      y1={PAD.top}
                      y2={H - PAD.bottom}
                      stroke="#E2DFD7"
                      strokeWidth="1"
                    />
                    <text
                      x={xPos(ms)}
                      y={H - PAD.bottom + 20}
                      textAnchor="middle"
                      fill="#78766E"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {ms}ms
                    </text>
                  </g>
                ))}

                {/* Constraint threshold hairlines */}
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={floorY}
                  y2={floorY}
                  stroke="#059669"
                  strokeWidth="1.25"
                  strokeDasharray="4 4"
                />
                {latencyMs <= X_MAX && (
                  <line
                    x1={latX}
                    x2={latX}
                    y1={PAD.top}
                    y2={H - PAD.bottom}
                    stroke="#D97706"
                    strokeWidth="1.25"
                    strokeDasharray="4 4"
                  />
                )}

                {/* Axes border */}
                <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="#C8C4B8" />
                <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="#C8C4B8" />

                {/* Snapping technical reticle */}
                <g ref={reticleRef} transform={`translate(${xPos(600)}, ${yPos(0.93)})`}>
                  <circle r="18" fill="none" stroke="#059669" strokeWidth="1.25" strokeOpacity="0.65" />
                  <line x1="-26" x2="-12" y1="0" y2="0" stroke="#059669" strokeWidth="1.25" />
                  <line x1="12" x2="26" y1="0" y2="0" stroke="#059669" strokeWidth="1.25" />
                  <line x1="0" x2="0" y1="-26" y2="-12" stroke="#059669" strokeWidth="1.25" />
                  <line x1="0" x2="0" y1="12" y2="26" stroke="#059669" strokeWidth="1.25" />
                </g>

                {/* Candidate nodes */}
                {candidates.map((c) => {
                  const cx = xPos(c.p95_ms);
                  const cy = yPos(c.quality);
                  const color = c.is_recommended
                    ? "#059669"
                    : c.qualifies
                    ? "#121311"
                    : "#78766E";
                  const isActive = activeCandidate?.model === c.model;
                  return (
                    <g
                      key={c.model}
                      transform={`translate(${cx}, ${cy})`}
                      className="cursor-pointer"
                      onClick={() => setSelectedModel(c.model)}
                      role="button"
                      tabIndex={0}
                      aria-label={`Inspect ${c.model}, quality ${c.quality}, p95 ${c.p95_ms}ms`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedModel(c.model);
                        }
                      }}
                    >
                      <circle r={isActive ? 9 : 7} fill="#FCFBF8" stroke={color} strokeWidth={isActive ? 2.5 : 2} />
                      <circle r={3} fill={color} />
                      <text
                        x={cx > W - 130 ? -14 : 14}
                        y={-10}
                        textAnchor={cx > W - 130 ? "end" : "start"}
                        fill="#121311"
                        fontSize="12"
                        fontWeight="500"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {c.model}
                      </text>
                      <text
                        x={cx > W - 130 ? -14 : 14}
                        y={6}
                        textAnchor={cx > W - 130 ? "end" : "start"}
                        fill="#615F58"
                        fontSize="11"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        ${c.est_cost_per_request}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Simulated Savings Diff Card + Candidate Rank Table */}
          <div className="lg:col-span-5 flex flex-col gap-4 min-w-0">
            <div className="panel p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs text-muted">Selected candidate</span>
                  <h3 className="m-0 mt-1 text-xl font-semibold text-ink mono-num">
                    {activeCandidate?.model ?? "none"}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {activeCandidate?.is_recommended && (
                    <span className="badge badge-accent">Rank 1 pick</span>
                  )}
                  {activeCandidate && !activeCandidate.qualifies && (
                    <span className="badge badge-crit">Disqualified</span>
                  )}
                </div>
              </div>

              {activeCandidate && (
                <dl className="mt-5 grid grid-cols-2 gap-4 m-0">
                  <div className="panel-subtle p-3">
                    <dt className="text-xs text-muted">Est. cost / request</dt>
                    <dd className="m-0 mt-1 mono-num text-base font-medium text-ink">
                      ${activeCandidate.est_cost_per_request}
                    </dd>
                  </div>
                  <div className="panel-subtle p-3">
                    <dt className="text-xs text-muted">Simulated savings</dt>
                    <dd
                      className={`m-0 mt-1 mono-num text-base font-medium ${
                        activeCandidate.est_savings_pct > 0 ? "text-accent-ink" : "text-ink"
                      }`}
                    >
                      {activeCandidate.est_savings_pct.toFixed(1)}%
                    </dd>
                  </div>
                  <div className="panel-subtle p-3">
                    <dt className="text-xs text-muted">Quality (risk vs current)</dt>
                    <dd className="m-0 mt-1 mono-num text-sm text-ink">
                      {activeCandidate.quality.toFixed(2)} ({activeCandidate.quality_risk >= 0 ? "-" : "+"}
                      {Math.abs(activeCandidate.quality_risk).toFixed(3)})
                    </dd>
                  </div>
                  <div className="panel-subtle p-3">
                    <dt className="text-xs text-muted">Latency (p95) / Rank</dt>
                    <dd className="m-0 mt-1 mono-num text-sm text-ink">
                      {activeCandidate.p95_ms}ms / {activeCandidate.rank ? `#${activeCandidate.rank}` : "n/a"}
                    </dd>
                  </div>
                </dl>
              )}

              <p className="mt-4 mb-0 text-xs text-muted">
                Backend decision: {result.reason}. Savings are simulated from a placeholder eval matrix.
              </p>
            </div>

            <div className="table-scroll" role="region" aria-label="Route candidates" tabIndex={0}>
              <table style={{ minWidth: 380 }}>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">Rank</th>
                    <th>Constraints</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((c) => (
                    <tr
                      key={c.model}
                      className="cursor-pointer"
                      onClick={() => setSelectedModel(c.model)}
                    >
                      <td className="mono-num text-ink">{c.model}</td>
                      <td className="num text-ink">{c.rank ? `#${c.rank}` : "n/a"}</td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <span className={`badge ${c.meets_quality ? "badge-accent" : "badge-crit"}`}>
                            Q {c.meets_quality ? "ok" : "low"}
                          </span>
                          <span className={`badge ${c.meets_latency ? "badge-accent" : "badge-warn"}`}>
                            L {c.meets_latency ? "ok" : "slow"}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
