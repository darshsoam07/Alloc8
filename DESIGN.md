# Design
Warm neutral canvas (#f4f1ea), off-white surfaces (#fbfaf6), ink (#1b1f1c), forest accent (#1f5d46), slate secondary (#5b6670), amber warning (#b7791f), red critical (#b42318). Red is used only for the 'unallocated' bucket.
Type: IBM Plex Sans (UI) and IBM Plex Mono with tabular numerals (money, counts). Spacing scale 4/8/16/24/40 as CSS variables in `src/styles.css`. One nav, tables over cards, no gradients, glass, glow or 3D. Reduced motion respected.
Deviations from the brief: plain CSS tokens instead of Tailwind, and in-table bars instead of ECharts, to keep dependencies minimal. Geist was not evaluated.
