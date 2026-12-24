# Alloc8 — Design System (`Daylight Paper-Technical`)

## 1. Aesthetic Direction
Alloc8 pairs **architectural drafting paper** with **deterministic financial telemetry**. Every surface favors high-contrast daylight legibility, structural hairlines, corner L-brackets, and zero decorative gradients or dark/navy SaaS clichés.

## 2. Color Tokens

### Surfaces
| Role | Hex | Usage |
|---|---|---|
| Canvas | `#F5F4EF` | Primary warm stone-paper app & landing background (+ 3.5% `feTurbulence` grain) |
| Well / Header | `#ECEAE3` | Recessed table headers, control wells, secondary groupings |
| Card | `#FCFBF8` | Elevated ledger cards and inspector panels |
| 3D Stage Well | `#FCFBF9` | Blueprint maquette viewport (`24px` `#E7E5DE` grid) |
| Active Surface | `#FFFFFF` | Active tab, selected control, or focused input |

### Ink & Borders
| Role | Hex | Usage |
|---|---|---|
| Primary Ink & CTA | `#121311` | Headlines, primary figures, solid primary buttons |
| Body Ink | `#4A4944` | Descriptions, table rows, remediation copy |
| Muted Mono | `#615F58` / `#78766E` | Axis labels, timestamps, impact basis captions |
| Hairline Border | `#E2DFD7` | `1px` structural dividers and card rules |
| Corner L-Brackets | `#ABA698` / `#C8C4B8` | Technical framing marks on primary containers |

### Semantic Signals
| Signal | Foreground | Surface Tint | Meaning |
|---|---|---|---|
| Healthy / Savings | `#059669` | `#ECFDF5` | Qualifying route savings, healthy utilization, live status |
| Shared / Unattributed | `#D97706` | `#FFFBEB` | Shared GPU pool splits & `unattributed_spend` (never called waste) |
| Anomaly / Critical | `#DC2626` | `#FEF2F2` | Confirmed `estimated_waste`, spikes, token runaways, idle GPUs |

*Banned palette:* No dark mode navy, slate-blue, neon purple, or glassmorphic blurs.

## 3. Typography
- **UI & Prose:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`) — tight tracking on display headings, crisp sentence-case labels.
- **Telemetry & Money:** `JetBrains Mono` with `font-variant-numeric: tabular-nums` mandatory on all USD amounts, token counts, percentages, latencies (`p95_ms`), and candidate ranks.
- **Decimal Honesty:** Format currency strings via `formatDecimalUsd()` (comma grouping without floating-point rounding).

## 4. Spatial & Motion Architecture
- **Hero Maquette (`TopologyCanvas`):** Solid 3-face Three.js architectural maquette (`NoToneMapping`), emerald/amber workload cubes, contact shadows, `TubeGeometry` conduits, subtle mouse orbit, and horizontal emerald `Replay scan` beam.
- **Scroll Narrative (`LandingPage`):** 3 pinned/scrubbed chapters powered by Lenis + GSAP `ScrollTrigger` (01 Allocation Ledger, 02 Pareto Routing Frontier, 03 90-Day Anomaly Timeline).
- **Accessibility & Reduced Motion:** Respect `prefers-reduced-motion: reduce` across CSS, GSAP/Lenis, and WebGL (disable auto-orbit/scrub animations and render static readable states).
- **Offline Resilience:** Every view discloses `"live"` vs `"snapshot"` mode and synthetic `seed=42` provenance.
