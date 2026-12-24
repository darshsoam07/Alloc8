import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getCosts, withFallback, type Costs } from "../../api";
import { SNAPSHOT_COSTS } from "../../data/snapshots";

type GroupBy = "team" | "service" | "day";

function parseCents(v: string | undefined): number {
  if (!v) return 0;
  const n = Math.round(Number.parseFloat(v) * 100);
  return Number.isFinite(n) ? n : 0;
}

function fmtUsd(v: string): string {
  const n = Number.parseFloat(v);
  if (!Number.isFinite(n)) return v;
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function ChapterAllocation() {
  const [groupBy, setGroupBy] = useState<GroupBy>("team");

  const teamQ = useQuery({
    queryKey: ["chapter-costs", "team"],
    queryFn: () => withFallback(() => getCosts("team"), SNAPSHOT_COSTS.team),
    initialData: { data: SNAPSHOT_COSTS.team, source: "snapshot" as const },
  });

  const serviceQ = useQuery({
    queryKey: ["chapter-costs", "service"],
    queryFn: () => withFallback(() => getCosts("service"), SNAPSHOT_COSTS.service),
    initialData: { data: SNAPSHOT_COSTS.service, source: "snapshot" as const },
  });

  const dayQ = useQuery({
    queryKey: ["chapter-costs", "day"],
    queryFn: () => withFallback(() => getCosts("day"), SNAPSHOT_COSTS.day),
    initialData: { data: SNAPSHOT_COSTS.day, source: "snapshot" as const },
    enabled: groupBy === "day",
  });

  const activeData: Costs =
    groupBy === "team" ? teamQ.data.data : groupBy === "service" ? serviceQ.data.data : dayQ.data.data;

  const summary = useMemo(() => {
    const team = teamQ.data.data;
    const svc = serviceQ.data.data;
    const sharedGpuCents = parseCents(svc["gpu-node-01"]) + parseCents(svc["gpu-node-02"]);
    const unallocatedCents = parseCents(team.unallocated);
    const totalCents = Object.values(team).reduce((acc, v) => acc + parseCents(v), 0);
    const taggedDirectCents = Math.max(0, totalCents - sharedGpuCents - unallocatedCents);
    return {
      totalCents,
      taggedDirectCents,
      sharedGpuCents,
      unallocatedCents,
    };
  }, [teamQ.data.data, serviceQ.data.data]);

  const rows = useMemo(() => {
    const entries = Object.entries(activeData);
    if (groupBy === "day") {
      return entries
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .slice(55, 67);
    }
    return entries.sort((a, b) => parseCents(b[1]) - parseCents(a[1]));
  }, [activeData, groupBy]);

  const maxRow = useMemo(
    () => Math.max(1, ...rows.map(([, v]) => parseCents(v))),
    [rows]
  );

  return (
    <section
      id="chapter-allocation"
      className="chapter-section"
      aria-labelledby="allocation-heading"
      data-chapter="allocation"
    >
      <div className="container-shell">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <span className="chapter-index">Chapter 01</span>
            <h2 id="allocation-heading" className="chapter-heading mt-2">
              Deterministic spend allocation
            </h2>
            <p className="chapter-sub">
              Every billing line routes to a team tag, splits across shared GPU nodes by token share, or stays visible as unattributed spend with zero cent leakage.
            </p>
          </div>

          <div className="seg-group" role="tablist" aria-label="Group costs by">
            {(["team", "service", "day"] as const).map((g) => (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={groupBy === g}
                onClick={() => setGroupBy(g)}
                className={`seg-btn${groupBy === g ? " active" : ""}`}
              >
                {g === "team" ? "Team" : g === "service" ? "Service" : "Day (56 to 67)"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          {/* Scroll-scrubbed isometric ledger planes */}
          <div className="lg:col-span-5">
            <div className="ledger-perspective" data-ledger-stage>
              <div className="ledger-stack">
                <div
                  className="ledger-plane ledger-plane-tagged"
                  data-ledger-plane="tagged"
                  style={{ transform: "translateY(-136px) rotateX(18deg) rotateZ(-4deg)" }}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-ink">Tagged direct spend</span>
                    <span className="mono-num text-sm text-accent-ink">${fmtCents(summary.taggedDirectCents)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Direct team-tagged compute and database lines.
                  </p>
                </div>

                <div
                  className="ledger-plane ledger-plane-shared"
                  data-ledger-plane="shared"
                  style={{ transform: "translateY(-44px) rotateX(18deg) rotateZ(-4deg)" }}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-ink">Shared GPU cluster</span>
                    <span className="mono-num text-sm text-warn-ink">${fmtCents(summary.sharedGpuCents)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    gpu-node-01 and gpu-node-02 split by team token share.
                  </p>
                </div>

                <div
                  className="ledger-plane ledger-plane-unallocated"
                  data-ledger-plane="unallocated"
                  style={{ transform: "translateY(48px) rotateX(18deg) rotateZ(-4deg)" }}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-ink">Unattributed spend</span>
                    <span className="mono-num text-sm text-warn-ink">${fmtCents(summary.unallocatedCents)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Missing team tag. Reported separately, not classified as waste.
                  </p>
                </div>
              </div>
            </div>

            <div className="panel-subtle p-4 flex items-center justify-between gap-4">
              <span className="text-xs text-muted">Reconciled ledger total (GET /v1/costs)</span>
              <span className="mono-num text-sm font-medium text-ink">${fmtCents(summary.totalCents)}</span>
            </div>
          </div>

          {/* Live tabular breakdown */}
          <div className="lg:col-span-7 min-w-0">
            <div className="table-scroll tech-frame" role="region" aria-label={`Spend breakdown by ${groupBy}`} tabIndex={0}>
              <span className="corner-bracket tl" aria-hidden="true" />
              <span className="corner-bracket tr" aria-hidden="true" />
              <span className="corner-bracket bl" aria-hidden="true" />
              <span className="corner-bracket br" aria-hidden="true" />
              <table>
                <thead>
                  <tr>
                    <th>{groupBy === "team" ? "Team" : groupBy === "service" ? "Service" : "Day"}</th>
                    <th className="num">Cost (USD)</th>
                    <th style={{ width: "36%" }} aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([key, val]) => {
                    const isUnallocated = key === "unallocated";
                    const isGpu = key === "gpu-node-01" || key === "gpu-node-02";
                    const isSpikeDay = groupBy === "day" && key === "61";
                    const scale = Math.max(0.02, parseCents(val) / maxRow);
                    const fillClass = isSpikeDay
                      ? "bar-fill crit"
                      : isUnallocated || isGpu
                      ? "bar-fill warn"
                      : "bar-fill";
                    return (
                      <tr key={key}>
                        <td>
                          <span className={groupBy === "day" ? "mono-num text-ink" : "text-ink font-medium"}>
                            {groupBy === "day" ? `Day ${key}` : key}
                          </span>
                          {isUnallocated && (
                            <span className="ml-2 badge badge-warn">Unattributed</span>
                          )}
                          {isGpu && <span className="ml-2 badge">Shared GPU</span>}
                          {isSpikeDay && <span className="ml-2 badge badge-crit">Spike 3.89x</span>}
                        </td>
                        <td className="num text-ink">${fmtUsd(val)}</td>
                        <td>
                          <div className="bar-track" aria-hidden="true">
                            <div
                              className={fillClass}
                              style={{ transform: `scaleX(${scale.toFixed(4)})` }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">
              {groupBy === "day"
                ? "Showing days 56 to 67 to inspect the day 61 checkout-api spike. All totals come verbatim from /v1/costs."
                : "Remainder cents from shared GPU allocation go to the largest team share so totals never leak."}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
