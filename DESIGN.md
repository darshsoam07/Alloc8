# Design
Warm neutral canvas (#f4f1ea), off-white surfaces (#fbfaf6), ink (#1b1f1c), forest accent (#1f5d46), slate secondary (#5b6670), amber warning (#b7791f), red critical (#b42318). Red is used only for the 'unallocated' bucket.
Type: IBM Plex Sans (UI) and IBM Plex Mono with tabular numerals (money, counts). Spacing scale 4/8/16/24/40 as CSS variables in `src/styles/index.css`; the same tokens are mapped into the Tailwind theme. One nav, tables over cards, no gradients, glass, glow or 3D. Reduced motion respected.
Tailwind CSS v4 (`@tailwindcss/vite`) is used for utilities, with its preflight reset excluded so existing pages keep their rendering. Deviation from the brief: in-table bars instead of ECharts, to keep dependencies minimal. Geist was not evaluated.
