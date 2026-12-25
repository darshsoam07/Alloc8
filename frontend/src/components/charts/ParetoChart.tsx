import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { Candidate } from "../../api";
import { reducedMotion } from "../../lib/motion";

const L = 56, R = 600, TOP = 24, BASE = 280, STRIP = 372;

/** Cost (log scale) against quality, plus a p95 latency strip. Number() is used for pixel positions only. */
export function ParetoChart({ candidates, floor, limit }: { candidates: Candidate[]; floor: number; limit: number }) {
  const root = useRef<SVGSVGElement>(null); const placed = useRef(false);
  const logs = candidates.map(c => Math.log10(Number(c.est_cost_per_request)));
  const lo = Math.min(...logs) - 0.25, hi = Math.max(...logs) + 0.25;
  const x = (i: number) => L + (logs[i] - lo) / (hi - lo) * (R - L);
  const qMin = Math.max(0, Math.floor((Math.min(floor, ...candidates.map(c => c.quality)) - 0.05) * 10) / 10);
  const y = (q: number) => BASE - (q - qMin) / (1.02 - qMin) * (BASE - TOP);
  const msMax = Math.max(limit, ...candidates.map(c => c.p95_ms)) * 1.12;
  const ms = (v: number) => L + v / msMax * (R - L);

  useGSAP(() => {
    const instant = reducedMotion() || !placed.current;
    candidates.forEach((c, i) => {
      for (const [sel, pos] of [[`[data-point="${c.model}"]`, { x: x(i), y: y(c.quality) }], [`[data-ms="${c.model}"]`, { x: ms(c.p95_ms), y: STRIP }]] as const) {
        if (instant) gsap.set(sel, pos); else gsap.to(sel, { ...pos, duration: 0.45, ease: "power3.out", overwrite: true });
      }
    });
    placed.current = true;
  }, { scope: root, dependencies: [logs.join(), qMin, msMax] });

  const shape = (c: Candidate, r: number) => <>
    {c.is_current && <rect className="current" x={-r - 5} y={-r - 5} width={2 * r + 10} height={2 * r + 10} transform="rotate(45)" />}
    {c.is_recommended && <circle className="ring" r={r + 5} />}
    <circle className={c.is_recommended ? "dot-rec" : c.qualifies ? "dot-ok" : "dot-off"} r={r} />
  </>;
  const tags = (c: Candidate) => [c.is_recommended && "recommended", c.is_current && "current", !c.qualifies && "ruled out"].filter(Boolean).join(", ");

  return <svg ref={root} className="pareto" viewBox="0 0 640 420" role="img"
    aria-label={`Cost and quality trade-off. Quality floor ${floor}, latency limit ${limit} ms. ${candidates.map(c => `${c.model}: quality ${c.quality}, $${c.est_cost_per_request} per request, p95 ${c.p95_ms} ms, ${tags(c) || "qualifies"}`).join(". ")}. The table below lists the same figures.`}>
    <rect className="zone" x={L} y={y(floor)} width={R - L} height={Math.max(0, BASE - y(floor))} />
    <line className="limit" x1={L} x2={R} y1={y(floor)} y2={y(floor)} /><text x={R} y={y(floor) - 6} textAnchor="end">quality floor {floor}</text>
    <line className="axis" x1={L} x2={R} y1={BASE} y2={BASE} /><line className="axis" x1={L} x2={L} y1={TOP} y2={BASE} />
    <text x={4} y={14}>quality</text><text x={4} y={y(1) + 4}>1.0</text><text x={4} y={BASE}>{qMin}</text>
    <text x={R} y={BASE + 20} textAnchor="end">cost per request, log scale →</text>
    <rect className="zone" x={ms(limit)} y={STRIP - 24} width={Math.max(0, R - ms(limit))} height={48} />
    <line className="limit" x1={ms(limit)} x2={ms(limit)} y1={STRIP - 24} y2={STRIP + 24} />
    <line className="axis" x1={L} x2={R} y1={STRIP} y2={STRIP} />
    <text x={4} y={STRIP + 4}>p95</text><text x={Math.min(ms(limit), R - 60)} y={STRIP - 30} textAnchor="middle">limit {limit} ms</text>
    {candidates.map(c => <g key={c.model} data-point={c.model}>{shape(c, 10)}<text className="name" y={-22} textAnchor="middle">{c.model}</text>
      <text y={30} textAnchor="middle">${c.est_cost_per_request}</text></g>)}
    {candidates.map(c => <g key={c.model} data-ms={c.model}>{shape(c, 6)}<text y={32} textAnchor="middle">{c.p95_ms} ms</text></g>)}
  </svg>;
}
