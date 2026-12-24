import { useQuery } from "@tanstack/react-query";
import { getAnomalies, withFallback } from "../api";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { SNAPSHOT_ANOMALIES } from "../data/snapshots";
import { formatDecimalUsd } from "../lib/numbers";

export function AnomaliesPage() {
  const q = useQuery({
    queryKey: ["console-anomalies"],
    queryFn: () => withFallback(getAnomalies, SNAPSHOT_ANOMALIES),
  });

  const payload = q.data?.data ?? SNAPSHOT_ANOMALIES;

  return (
    <Page
      title="Anomalies"
      sub="Detector hits with severity, stated dollar-impact calculation method, and remediation. Untagged spend is separated as unattributed_spend."
    >
      <Demo />
      {q.data?.source === "snapshot" && (
        <div className="banner" role="status">
          Backend unreachable. Showing verbatim snapshot captured from MemoryStore (seed 42).
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-8">
        <div className="panel p-5">
          <span className="text-xs text-muted">Active alerts</span>
          <div className="mt-2 mono-num text-2xl font-medium text-ink">
            {payload.summary.total}
          </div>
          <span className="text-xs text-muted">
            {payload.summary.by_severity.critical} critical, {payload.summary.by_severity.warning} warning
          </span>
        </div>
        <div className="panel p-5">
          <span className="text-xs text-muted">Estimated waste (USD)</span>
          <div className="mt-2 mono-num text-2xl font-medium text-crit-ink">
            ${formatDecimalUsd(payload.summary.estimated_waste_usd)}
          </div>
          <span className="text-xs text-muted">Spikes, idle GPU, token runaways</span>
        </div>
        <div className="panel p-5">
          <span className="text-xs text-muted">Unattributed spend (USD)</span>
          <div className="mt-2 mono-num text-2xl font-medium text-warn-ink">
            ${formatDecimalUsd(payload.summary.unattributed_usd)}
          </div>
          <span className="text-xs text-muted">Missing team tag, not waste</span>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        {payload.alerts.map((alert) => (
          <article key={alert.id} className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className={`badge ${alert.severity === "critical" ? "badge-crit" : "badge-warn"}`}>
                    {alert.severity}
                  </span>
                  <span className={`badge ${alert.impact_kind === "unattributed_spend" ? "badge-warn" : "badge-crit"}`}>
                    {alert.impact_kind}
                  </span>
                  <span className="mono-num text-xs text-muted">
                    {alert.entity} (days {alert.first_day} to {alert.last_day})
                  </span>
                </div>
                <h2 className="m-0 text-base font-semibold text-ink">{alert.title}</h2>
              </div>
              <div className="mono-num text-lg font-medium text-ink">
                ${Number.parseFloat(alert.impact_usd).toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="panel-subtle p-3">
                <span className="text-xs text-muted">Impact basis</span>
                <p className="m-0 mt-1 text-sm text-ink-secondary leading-relaxed">{alert.impact_basis}</p>
              </div>
              <div className="panel-subtle p-3">
                <span className="text-xs text-muted">Remediation</span>
                <p className="m-0 mt-1 text-sm text-ink-secondary leading-relaxed">{alert.remediation}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </Page>
  );
}
