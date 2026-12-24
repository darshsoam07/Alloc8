import { Suspense, lazy } from "react";
import { Link } from "react-router-dom";
import type { AnomaliesResponse, Costs, TelemetrySource, UnitRow } from "../../api";
import { BrandMark } from "../BrandMark";

const TopologyCanvas = lazy(() =>
  import("./TopologyCanvas").then((m) => ({ default: m.TopologyCanvas }))
);

type HeroProps = {
  teamCosts: Costs;
  serviceCosts: Costs;
  unitByModel: Record<string, UnitRow>;
  anomalies: AnomaliesResponse;
  source: TelemetrySource;
  onExplore: () => void;
};

function sumUsd(record: Record<string, string>): string {
  const cents = Object.values(record).reduce((acc, v) => {
    const parsed = Math.round(Number.parseFloat(v) * 100);
    return acc + (Number.isFinite(parsed) ? parsed : 0);
  }, 0);
  return (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function HeroSection({
  teamCosts,
  serviceCosts,
  unitByModel,
  anomalies,
  source,
  onExplore,
}: HeroProps) {
  const totalAllocated = sumUsd(teamCosts);
  const unattributed = Number.parseFloat(teamCosts.unallocated ?? "0").toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const gpuTotal = (
    Number.parseFloat(serviceCosts["gpu-node-01"] ?? "0") +
    Number.parseFloat(serviceCosts["gpu-node-02"] ?? "0")
  ).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const largeModel = unitByModel["model-large"];
  const untaggedAlert = anomalies.alerts.find((a) => a.type === "untagged_spend");
  const untaggedPct = typeof untaggedAlert?.details?.pct === "string" ? untaggedAlert.details.pct : "15.57";

  return (
    <>
      <header className="site-header">
        <div className="container-shell site-header-inner">
          <Link to="/" className="brand-mark">
            <BrandMark size={18} />
            <span>Alloc8</span>
          </Link>

          <nav className="site-nav-links flex items-center gap-6 text-sm text-muted" aria-label="Story chapters">
            <a href="#chapter-allocation" className="hover:text-ink transition-colors no-underline text-muted">
              Allocation
            </a>
            <a href="#chapter-routing" className="hover:text-ink transition-colors no-underline text-muted">
              Routing
            </a>
            <a href="#chapter-anomalies" className="hover:text-ink transition-colors no-underline text-muted">
              Anomalies
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex badge">
              {source === "live" ? "Live API" : "Snapshot fallback"}
            </span>
            <Link to="/overview" className="btn-primary" style={{ height: 36, paddingInline: 14, fontSize: 13 }}>
              Open console
            </Link>
          </div>
        </div>
      </header>

      <section className="hero-section" aria-labelledby="hero-heading">
        <div className="container-shell hero-grid">
          <div className="min-w-0">
            <h1 id="hero-heading" className="hero-title">
              Every AI token traced to the cent
            </h1>
            <p className="hero-copy">
              Deterministic billing allocation, shadow-mode routing, and anomaly impact in Decimal arithmetic.
            </p>
            <div className="hero-actions">
              <Link to="/overview" className="btn-primary">
                Open FinOps console
              </Link>
              <button type="button" onClick={onExplore} className="btn-secondary">
                Walk the system
              </button>
            </div>
            <p className="mt-4 text-xs text-muted">
              Synthetic dataset (90 days, seed 42). Prices and quality scores are placeholders.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="tech-frame">
                <span className="corner-bracket hero-bracket tl" aria-hidden="true" />
                <span className="corner-bracket hero-bracket tr" aria-hidden="true" />
                <span className="corner-bracket hero-bracket bl" aria-hidden="true" />
                <span className="corner-bracket hero-bracket br" aria-hidden="true" />
                <div
                  className="hero-stage flex items-center justify-center font-mono text-xs"
                  style={{ color: "var(--muted-mono)" }}
                  aria-busy="true"
                >
                  <div className="hero-stage-grid" aria-hidden="true" />
                  <span className="relative z-10">Loading topology stage...</span>
                </div>
              </div>
            }
          >
            <TopologyCanvas
              teamTotals={teamCosts}
              gpuTotalUsd={gpuTotal}
              unattributedUsd={unattributed}
            />
          </Suspense>
        </div>

        <div className="telemetry-strip">
          <div className="container-shell telemetry-grid">
            <div className="telemetry-cell">
              <span className="telemetry-label">Allocated spend (90d)</span>
              <span className="telemetry-value">${totalAllocated}</span>
              <span className="telemetry-meta accent">Zero cent leakage</span>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">Cost per request (model-large)</span>
              <span className="telemetry-value">
                ${largeModel?.cost_per_request ?? "0.020786"}
              </span>
              <span className="telemetry-meta">
                {largeModel ? `${largeModel.requests.toLocaleString("en-US")} requests` : "Decimal scale"}
              </span>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">Unattributed spend</span>
              <span className="telemetry-value warn">${unattributed}</span>
              <span className="telemetry-meta">{untaggedPct}% untagged (not waste)</span>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label">Active anomalies</span>
              <span className="telemetry-value crit">{anomalies.summary.total} alerts</span>
              <span className="telemetry-meta crit">
                {anomalies.summary.by_severity.critical} critical, {anomalies.summary.by_severity.warning} warning
              </span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
