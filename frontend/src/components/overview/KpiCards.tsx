import { useRef } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Link } from "react-router-dom";
import type { Anomalies, Summary } from "../../api";
import { reducedMotion } from "../../lib/motion";
import { Counter } from "../motion/Counter";
import { Data } from "../ui/Data";

/** Mounts only once the figures exist, so its entrance stagger has cards to animate. */
export function KpiCards({ s, anomalies }: { s: Summary; anomalies: UseQueryResult<Anomalies> }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => { if (!reducedMotion()) gsap.from("[data-kpi]", { y: 16, autoAlpha: 0, duration: 0.5, stagger: 0.06, ease: "power3.out" }); }, { scope: root });
  return <section ref={root} className="kpis" aria-label="Headline figures">
    <div className="panel hero" data-kpi><h2>Billed spend</h2><p className="figure"><Counter prefix="$" value={s.total_spend_usd} /></p>
      <p className="note"><Counter prefix="$" value={s.unallocated_usd} /> has no owning team</p></div>
    <div className="panel" data-kpi><h2>AI requests</h2><p className="figure small"><Counter value={String(s.ai_requests)} /></p>
      {s.ai_cost_per_request_usd && <p className="note"><Counter prefix="$" value={s.ai_cost_per_request_usd} /> each</p>}</div>
    <div className="panel" data-kpi><h2>Estimated waste</h2>
      <Data q={anomalies}>{a => <><p className="figure small warn"><Counter prefix="$" value={a.summary.estimated_waste_usd} /></p>
        <p className="note"><Link to="/anomalies">{a.summary.total} alerts, {a.summary.by_severity.critical} critical</Link></p></>}</Data></div>
  </section>;
}
