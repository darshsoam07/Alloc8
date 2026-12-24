import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAnomalies, getCosts, getUnit, withFallback, type AnomalyAlert } from "../../api";
import { SNAPSHOT_ANOMALIES, SNAPSHOT_COSTS, SNAPSHOT_UNIT } from "../../data/snapshots";
import { formatDecimalUsd } from "../../lib/numbers";

type UnitBy = "customer" | "feature" | "model";

const TL_W = 920;
const TL_H = 196;
const TL_PAD = { top: 20, right: 20, bottom: 32, left: 56 };
const TL_PLOT_W = TL_W - TL_PAD.left - TL_PAD.right;
const TL_PLOT_H = TL_H - TL_PAD.top - TL_PAD.bottom;

export function ChapterAnomalies() {
  const [selectedId, setSelectedId] = useState<string>("cost_spike:checkout-api:61");
  const [unitBy, setUnitBy] = useState<UnitBy>("feature");

  const anomQ = useQuery({
    queryKey: ["chapter-anomalies"],
    queryFn: () => withFallback(getAnomalies, SNAPSHOT_ANOMALIES),
    initialData: { data: SNAPSHOT_ANOMALIES, source: "snapshot" as const },
  });

  const dayQ = useQuery({
    queryKey: ["chapter-costs-day-full"],
    queryFn: () => withFallback(() => getCosts("day"), SNAPSHOT_COSTS.day),
    initialData: { data: SNAPSHOT_COSTS.day, source: "snapshot" as const },
  });

  const unitQ = useQuery({
    queryKey: ["chapter-unit", unitBy],
    queryFn: () => withFallback(() => getUnit(unitBy), SNAPSHOT_UNIT[unitBy]),
    initialData: { data: SNAPSHOT_UNIT[unitBy], source: "snapshot" as const },
  });

  const anomalies = anomQ.data.data;
  const activeAlert: AnomalyAlert | undefined =
    anomalies.alerts.find((a) => a.id === selectedId) ?? anomalies.alerts[0];

  const series = useMemo(() => {
    return Object.entries(dayQ.data.data)
      .map(([d, v]) => ({ day: Number(d), cost: Number.parseFloat(v) }))
      .sort((a, b) => a.day - b.day);
  }, [dayQ.data.data]);

  const maxCost = useMemo(() => Math.max(1, ...series.map((p) => p.cost)), [series]);
  const xForDay = (day: number) => TL_PAD.left + ((day - 1) / Math.max(1, series.length - 1)) * TL_PLOT_W;
  const yForCost = (cost: number) => TL_PAD.top + (1 - cost / maxCost) * TL_PLOT_H;

  const polylinePts = useMemo(
    () => series.map((p) => `${xForDay(p.day).toFixed(1)},${yForCost(p.cost).toFixed(1)}`).join(" "),
    [series, maxCost]
  );

  const unitRows = useMemo(() => {
    return Object.entries(unitQ.data.data)
      .sort((a, b) => Number.parseFloat(b[1].cost) - Number.parseFloat(a[1].cost))
      .slice(0, 8);
  }, [unitQ.data.data]);

  return (
    <section
      id="chapter-anomalies"
      className="chapter-section"
      aria-labelledby="anomalies-heading"
      data-chapter="anomalies"
    >
      <div className="container-shell">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="chapter-index">Chapter 03</span>
            <h2 id="anomalies-heading" className="chapter-heading mt-2">
              Anomaly radar and unit economics
            </h2>
            <p className="chapter-sub">
              Detector hits surface with severity, explicit dollar-impact estimation basis, and remediation steps. Estimated waste is kept separate from unattributed spend.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="badge badge-crit">
              Est. waste <span className="mono-num">${formatDecimalUsd(anomalies.summary.estimated_waste_usd)}</span>
            </span>
            <span className="badge badge-warn">
              Unattributed <span className="mono-num">${formatDecimalUsd(anomalies.summary.unattributed_usd)}</span>
            </span>
          </div>
        </div>

        {/* Scroll-driven 90-day timeline scan stage */}
        <div className="mt-8 panel tech-frame p-4 sm:p-5">
          <span className="corner-bracket tl" aria-hidden="true" />
          <span className="corner-bracket tr" aria-hidden="true" />
          <span className="corner-bracket bl" aria-hidden="true" />
          <span className="corner-bracket br" aria-hidden="true" />
          <div className="flex items-center justify-between gap-4 mb-3">
            <span className="text-xs text-muted">90-day total daily spend (GET /v1/costs?group_by=day) with detector windows</span>
            <span className="mono-num text-xs text-muted-mono">Day 1 to Day {series.length}</span>
          </div>

          <div className="relative w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${TL_W} ${TL_H}`}
              className="w-full h-auto block"
              role="img"
              aria-label="90-day daily spend timeline marking idle GPU window days 36 to 60, checkout-api spike on day 61, and c-017 token runaway on day 75"
            >
              {/* Idle GPU span (days 36-60) */}
              <rect
                x={xForDay(36)}
                y={TL_PAD.top}
                width={xForDay(60) - xForDay(36)}
                height={TL_PLOT_H}
                fill="#FFFBEB"
              />
              <text x={xForDay(48)} y={TL_PAD.top + 14} textAnchor="middle" fill="#B45309" fontSize="11" fontFamily="JetBrains Mono, monospace">
                idle gpu (36-60)
              </text>

              {/* Y gridlines */}
              {[0, maxCost * 0.5, maxCost].map((v, i) => (
                <g key={i}>
                  <line
                    x1={TL_PAD.left}
                    x2={TL_W - TL_PAD.right}
                    y1={yForCost(v)}
                    y2={yForCost(v)}
                    stroke="#E2DFD7"
                  />
                  <text
                    x={TL_PAD.left - 8}
                    y={yForCost(v) + 4}
                    textAnchor="end"
                    fill="#78766E"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    ${Math.round(v)}
                  </text>
                </g>
              ))}

              {/* Daily spend polyline */}
              <polyline
                fill="none"
                stroke="#121311"
                strokeWidth="1.6"
                points={polylinePts}
              />

              {/* Critical markers: day 61 spike, day 75 token runaway */}
              <line x1={xForDay(61)} x2={xForDay(61)} y1={TL_PAD.top} y2={TL_H - TL_PAD.bottom} stroke="#DC2626" strokeDasharray="3 3" />
              <circle cx={xForDay(61)} cy={yForCost(series.find((s) => s.day === 61)?.cost ?? 0)} r="4.5" fill="#DC2626" />
              <text x={xForDay(61) + 6} y={TL_PAD.top + 28} fill="#B91C1C" fontSize="11" fontFamily="JetBrains Mono, monospace">
                d61 spike
              </text>

              <line x1={xForDay(75)} x2={xForDay(75)} y1={TL_PAD.top} y2={TL_H - TL_PAD.bottom} stroke="#DC2626" strokeDasharray="3 3" />
              <circle cx={xForDay(75)} cy={yForCost(series.find((s) => s.day === 75)?.cost ?? 0)} r="4" fill="#DC2626" />
              <text x={xForDay(75) + 6} y={TL_PAD.top + 44} fill="#B91C1C" fontSize="11" fontFamily="JetBrains Mono, monospace">
                d75 runaway
              </text>

              {/* Scroll-scrubbed scan hairline */}
              <line
                data-timeline-scan
                x1={TL_PAD.left}
                x2={TL_PAD.left}
                y1={TL_PAD.top}
                y2={TL_H - TL_PAD.bottom}
                stroke="#059669"
                strokeWidth="2"
              />

              {/* X labels */}
              {[1, 15, 30, 45, 60, 75, 90].map((d) => (
                <text
                  key={d}
                  x={xForDay(d)}
                  y={TL_H - 10}
                  textAnchor="middle"
                  fill="#78766E"
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  d{d}
                </text>
              ))}
            </svg>
          </div>
        </div>

        {/* Anomaly cards + detail inspector */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="lg:col-span-5 flex flex-col gap-3">
            {anomalies.alerts.map((a) => {
              const selected = a.id === activeAlert?.id;
              const sevClass = a.severity === "critical" ? "badge-crit" : "badge-warn";
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedId(a.id)}
                  className={`w-full text-left p-4 rounded-lg border cursor-pointer transition-colors ${
                    selected
                      ? "bg-surface-active border-line-strong"
                      : "bg-surface border-line hover:bg-surface-active"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`badge ${sevClass}`}>{a.severity}</span>
                    <span className="mono-num text-sm font-medium text-ink">
                      ${Number.parseFloat(a.impact_usd).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <p className="m-0 mt-2 text-sm font-medium text-ink">{a.title}</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
                    <span className="mono-num">{a.entity}</span>
                    <span className={a.impact_kind === "unattributed_spend" ? "text-warn-ink" : "text-muted"}>
                      {a.impact_kind}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7 flex flex-col gap-6 min-w-0">
            {activeAlert && (
              <div className="panel p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-lg font-semibold text-ink">{activeAlert.title}</h3>
                  <span className={`badge ${activeAlert.impact_kind === "unattributed_spend" ? "badge-warn" : "badge-crit"}`}>
                    {activeAlert.impact_kind}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="panel-subtle p-3">
                    <span className="text-xs text-muted">Impact basis (stated method)</span>
                    <p className="m-0 mt-1 text-sm text-ink-secondary leading-relaxed">{activeAlert.impact_basis}</p>
                  </div>
                  <div className="panel-subtle p-3">
                    <span className="text-xs text-muted">Recommended action</span>
                    <p className="m-0 mt-1 text-sm text-ink-secondary leading-relaxed">{activeAlert.remediation}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Unit Economics panel */}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <span className="text-sm font-medium text-ink">Unit economics (GET /v1/unit-economics)</span>
                <div className="seg-group" role="tablist" aria-label="Unit economics grouping">
                  {(["feature", "model", "customer"] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      role="tab"
                      aria-selected={unitBy === b}
                      onClick={() => setUnitBy(b)}
                      className={`seg-btn${unitBy === b ? " active" : ""}`}
                    >
                      {b === "feature" ? "Feature" : b === "model" ? "Model" : "Customer"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="table-scroll" role="region" aria-label={`Unit economics by ${unitBy}`} tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>{unitBy === "feature" ? "Feature" : unitBy === "model" ? "Model" : "Customer"}</th>
                      <th className="num">Requests</th>
                      <th className="num">Cost (USD)</th>
                      <th className="num">Cost / request</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unitRows.map(([k, v]) => (
                      <tr key={k}>
                        <td className="mono-num text-ink">{k}</td>
                        <td className="num text-ink-secondary">{v.requests.toLocaleString("en-US")}</td>
                        <td className="num text-ink">${v.cost}</td>
                        <td className={`num ${k === "research-agent" ? "text-crit-ink" : "text-accent-ink"}`}>
                          ${v.cost_per_request}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
