import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { getAnomalies, getCosts, getUnit, withFallback } from "../api";
import { BrandMark } from "../components/BrandMark";
import { ChapterAllocation } from "../components/chapters/ChapterAllocation";
import { ChapterAnomalies } from "../components/chapters/ChapterAnomalies";
import { ChapterRouting } from "../components/chapters/ChapterRouting";
import { HeroSection } from "../components/hero/HeroSection";
import { SNAPSHOT_ANOMALIES, SNAPSHOT_COSTS, SNAPSHOT_UNIT } from "../data/snapshots";

gsap.registerPlugin(ScrollTrigger);

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement | null>(null);

  const teamQ = useQuery({
    queryKey: ["landing-costs", "team"],
    queryFn: () => withFallback(() => getCosts("team"), SNAPSHOT_COSTS.team),
    initialData: { data: SNAPSHOT_COSTS.team, source: "snapshot" as const },
  });
  const serviceQ = useQuery({
    queryKey: ["landing-costs", "service"],
    queryFn: () => withFallback(() => getCosts("service"), SNAPSHOT_COSTS.service),
    initialData: { data: SNAPSHOT_COSTS.service, source: "snapshot" as const },
  });
  const modelQ = useQuery({
    queryKey: ["landing-unit", "model"],
    queryFn: () => withFallback(() => getUnit("model"), SNAPSHOT_UNIT.model),
    initialData: { data: SNAPSHOT_UNIT.model, source: "snapshot" as const },
  });
  const anomQ = useQuery({
    queryKey: ["landing-anomalies"],
    queryFn: () => withFallback(getAnomalies, SNAPSHOT_ANOMALIES),
    initialData: { data: SNAPSHOT_ANOMALIES, source: "snapshot" as const },
  });

  const isLive =
    teamQ.data.source === "live" &&
    serviceQ.data.source === "live" &&
    modelQ.data.source === "live" &&
    anomQ.data.source === "live";

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || !rootRef.current) return;

    const lenis = new Lenis({
      lerp: 0.08,
      smoothWheel: true,
      wheelMultiplier: 0.9,
      anchors: true,
    });

    lenis.on("scroll", ScrollTrigger.update);
    const onTick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      // Chapter 01: scroll-scrubbed isometric ledger plane separation
      const ledgerStage = rootRef.current?.querySelector("[data-ledger-stage]");
      if (ledgerStage) {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: "#chapter-allocation",
            start: "top 75%",
            end: "center 35%",
            scrub: 0.9,
          },
        });
        tl.fromTo(
          "[data-ledger-plane='tagged']",
          { y: -92, rotateX: 10 },
          { y: -148, rotateX: 18, ease: "none" },
          0
        )
          .fromTo(
            "[data-ledger-plane='shared']",
            { y: -44, rotateX: 10 },
            { y: -44, rotateX: 18, ease: "none" },
            0
          )
          .fromTo(
            "[data-ledger-plane='unallocated']",
            { y: 6, rotateX: 10 },
            { y: 60, rotateX: 18, ease: "none" },
            0
          );
      }

      // Chapter 03: scroll-scrubbed timeline scan line sweeping Day 1 -> Day 90
      const scanLine = rootRef.current?.querySelector("[data-timeline-scan]");
      if (scanLine) {
        gsap.fromTo(
          scanLine,
          { attr: { x1: 56, x2: 56 } },
          {
            attr: { x1: 900, x2: 900 },
            ease: "none",
            scrollTrigger: {
              trigger: "#chapter-anomalies",
              start: "top 70%",
              end: "bottom 55%",
              scrub: 0.8,
            },
          }
        );
      }
    }, rootRef);

    const onLoad = () => ScrollTrigger.refresh();
    window.addEventListener("load", onLoad);
    ScrollTrigger.refresh();

    return () => {
      window.removeEventListener("load", onLoad);
      ctx.revert();
      gsap.ticker.remove(onTick);
      lenis.destroy();
    };
  }, []);

  const scrollToChapters = () => {
    document.getElementById("chapter-allocation")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div ref={rootRef} className="min-h-screen bg-canvas text-ink">
      <main>
        <HeroSection
          teamCosts={teamQ.data.data}
          serviceCosts={serviceQ.data.data}
          unitByModel={modelQ.data.data}
          anomalies={anomQ.data.data}
          source={isLive ? "live" : "snapshot"}
          onExplore={scrollToChapters}
        />

        <ChapterAllocation />
        <ChapterRouting />
        <ChapterAnomalies />
      </main>

      <footer className="site-footer">
        <div className="container-shell flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <Link to="/" className="brand-mark">
              <BrandMark size={16} />
              <span>Alloc8</span>
            </Link>
            <p className="m-0 text-xs text-muted">
              Operational cost intelligence for AI and cloud workloads. Synthetic demo dataset (seed 42). Prices and quality scores are placeholders.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <Link to="/overview" className="text-ink-secondary hover:text-ink no-underline transition-colors">
              Overview
            </Link>
            <Link to="/allocations" className="text-ink-secondary hover:text-ink no-underline transition-colors">
              Allocations
            </Link>
            <Link to="/model-advisor" className="text-ink-secondary hover:text-ink no-underline transition-colors">
              Model advisor
            </Link>
            <Link to="/anomalies" className="text-ink-secondary hover:text-ink no-underline transition-colors">
              Anomalies
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
