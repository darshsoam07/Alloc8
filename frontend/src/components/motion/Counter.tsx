import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { reducedMotion } from "../../lib/motion";
import { formatFigure } from "../../lib/format";

/** Rolls from the previous value to the new one. The last frame is always the backend's exact string. */
export function Counter({ value, prefix = "", suffix = "" }: { value: string; prefix?: string; suffix?: string }) {
  const el = useRef<HTMLSpanElement>(null); const shown = useRef(0);
  const final = formatFigure(value, prefix, suffix);
  useGSAP(() => {
    const node = el.current!; const to = Number(value); const places = value.split(".")[1]?.length ?? 0;
    if (reducedMotion() || shown.current === to) { node.textContent = final; shown.current = to; return; }
    const state = { n: shown.current };
    gsap.to(state, { n: to, duration: 0.7, ease: "power3.out",
      onUpdate: () => { shown.current = state.n; node.textContent = formatFigure(state.n.toFixed(places), prefix, suffix); },
      onComplete: () => { node.textContent = final; } });
  }, { dependencies: [value, prefix, suffix] });
  return <><span ref={el} aria-hidden="true" data-counter /><span className="sr-only">{final}</span></>;
}
