import { useRef, useState } from "react";
import gsap from "gsap";
import { Flip } from "gsap/Flip";
import { useGSAP } from "@gsap/react";
import type { Costs } from "../../api";
import { cn } from "../../lib/cn";
import { reducedMotion } from "../../lib/motion";
import { ml } from "../../lib/numbers";
import { formatFigure as grouped } from "../../lib/format";

gsap.registerPlugin(Flip);

export function RankedBars({ data }: { data: Costs }) {
  const [byName, setByName] = useState(false);
  const list = useRef<HTMLUListElement>(null); const flip = useRef<ReturnType<typeof Flip.getState> | null>(null);
  const rows = Object.entries(data).sort((a, b) => byName ? a[0].localeCompare(b[0]) : ml(b[1]) - ml(a[1]));
  const max = Math.max(...rows.map(r => ml(r[1])));
  useGSAP(() => { if (flip.current) { Flip.from(flip.current, { duration: 0.45, ease: "power3.inOut" }); flip.current = null; } }, { dependencies: [byName], scope: list });
  const sort = () => { if (!reducedMotion() && list.current) flip.current = Flip.getState(list.current.children); setByName(v => !v); };
  return <>
    <button type="button" className="chip" onClick={sort}>Sorted by {byName ? "name" : "cost"}</button>
    <ul className="bars" ref={list}>{rows.map(([k, v]) => <li key={k} data-flip-id={k}>
      <span>{k}</span><span className="num">${grouped(v)}</span>
      <i className={cn("track-fill", k === "unallocated" && "crit")} style={{ transform: `scaleX(${max ? ml(v) / max : 0})` }} />
    </li>)}</ul>
  </>;
}

export function DailyColumns({ data }: { data: Costs }) {
  const days = Object.entries(data).sort((a, b) => Number(a[0]) - Number(b[0]));
  const [picked, setPicked] = useState<number | null>(null);
  const i = Math.min(picked ?? days.length - 1, days.length - 1); const max = Math.max(...days.map(d => ml(d[1])));
  return <div>
    <p className="readout">Day {days[i][0]}: <strong className="num">${grouped(days[i][1])}</strong></p>
    <div className="columns" aria-hidden="true">{days.map(([d, v], n) =>
      <i key={d} className={cn(n === i && "on")} onPointerEnter={() => setPicked(n)} style={{ transform: `scaleY(${max ? ml(v) / max : 0})` }} />)}</div>
    <input className="scrub" type="range" min={0} max={days.length - 1} value={i} aria-label="Day" aria-valuetext={`Day ${days[i][0]}, $${days[i][1]}`} onChange={e => setPicked(Number(e.target.value))} />
  </div>;
}
