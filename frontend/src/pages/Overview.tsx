import { useRef, useState } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { RefreshCw } from "lucide-react";
import { Data } from "../components/ui/Data";
import { Demo } from "../components/ui/Demo";
import { Page } from "../components/ui/Page";
import { KpiCards } from "../components/overview/KpiCards";
import { DailyColumns, RankedBars } from "../components/overview/Breakdown";
import { EconomicsTable } from "../components/overview/EconomicsTable";
import { useAnomalies, useSummary } from "../hooks/useSummary";
import { useCosts } from "../hooks/useCosts";
import { useUnitEconomics } from "../hooks/useUnitEconomics";
import { cn } from "../lib/cn";
import { reducedMotion } from "../lib/motion";

const POLL_MS = 15_000;

function Tabs<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return <div className="tabs" role="group" aria-label={label}>{options.map(o =>
    <button type="button" key={o} className={cn("chip", o === value && "on")} aria-pressed={o === value} onClick={() => onChange(o)}>{o}</button>)}</div>;
}

export function Overview() {
  const [live, setLive] = useState(true);
  const [group, setGroup] = useState<"team" | "service" | "day">("team");
  const [by, setBy] = useState<"customer" | "feature" | "model">("customer");
  const poll = live ? POLL_MS : false;
  const summary = useSummary(poll); const anomalies = useAnomalies(poll);
  const costs = useCosts(group, poll); const units = useUnitEconomics(by, poll);
  const client = useQueryClient(); const busy = useIsFetching() > 0;
  const failed = [summary, anomalies, costs, units].some(q => q.isError);
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => { if (!reducedMotion()) gsap.from("[data-enter]", { y: 16, autoAlpha: 0, duration: 0.5, stagger: 0.06, ease: "power3.out" }); }, { scope: root });

  return <Page title="Overview" sub="Where spend lands, and what each request costs."><div ref={root}><Demo />
    <div className="status" data-enter>
      <span className={cn("dot", live && !failed && "live", failed && "bad")} aria-hidden="true" />
      <span role="status">{failed ? "Last refresh failed. Showing earlier figures." : live ? "Checking every 15 seconds" : "Updates paused"}</span>
      {summary.dataUpdatedAt > 0 && <span>Updated {new Date(summary.dataUpdatedAt).toLocaleTimeString()}</span>}
      <button type="button" className="chip" aria-pressed={!live} onClick={() => setLive(v => !v)}>{live ? "Pause" : "Resume"}</button>
      <button type="button" className="chip" onClick={() => { void client.refetchQueries({ type: "active" }); }} disabled={busy}><RefreshCw size={14} aria-hidden="true" /> Refresh now</button>
    </div>

    <Data q={summary}>{s => <KpiCards s={s} anomalies={anomalies} />}</Data>

    <section className="panel" data-enter aria-labelledby="cost-h"><header><h2 id="cost-h">Cost breakdown</h2><Tabs label="Group costs by" options={["team", "service", "day"] as const} value={group} onChange={setGroup} /></header>
      <Data q={costs}>{d => group === "day" ? <DailyColumns data={d} /> : <RankedBars key={group} data={d} />}</Data></section>

    <section className="panel" data-enter aria-labelledby="unit-h"><header><h2 id="unit-h">Unit economics</h2><Tabs label="Group requests by" options={["customer", "feature", "model"] as const} value={by} onChange={setBy} /></header>
      <Data q={units}>{d => <EconomicsTable key={by} data={d} label={by} />}</Data></section>
  </div></Page>;
}
