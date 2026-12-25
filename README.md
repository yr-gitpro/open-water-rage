# Open Water — RAGE Edition (Vite + Web Worker + Pre-Baked PBR)

A high-performance, modular browser build of **Open Water** engineered for locked 60 FPS across devices with **GTA IV (RAGE Engine)-inspired lighting, ocean, and filmic post-processing**.

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default: `http://localhost:5173`).

For a production deploy (Cloudflare Pages, Vercel, Netlify, GitHub Pages):

```bash
npm run build
npm run preview
```

## Key Upgrades Over the Single-File HTML

- **GTA IV / RAGE Visual Pipeline (`src/engine/postprocess.js` & `src/shaders/ocean.js`)**:
  - Warm-amber highlight / cool slate-teal shadow filmic ACES color grading (toggleable anytime with **`K`** or the **`◈`** HUD button).
  - Interleaved-Gradient-Noise **16-tap crepuscular god rays** (2.5x faster than 40-tap, zero banding).
  - Horizontal anamorphic sun glare, subtle 35mm film grain, high-speed edge chromatic aberration, and wave splashdown lens shimmer.
  - Three calibrated atmospheric Time-of-Day palettes with `HemisphereLight` bounce + linear HDR PMREM reflections.
- **Automatic Dynamic Resolution Scaling (`src/engine/drs.js`)**:
  - Monitors rolling frame times and smoothly adjusts internal render resolution (`55%–100%`) and planar reflection cadence (`1x -> 2x -> sky/env fallback`) to hold 60 FPS regardless of device specs. Live FPS & DRS % appear in the top-left telemetry badge.
- **Off-Thread Terrain Web Worker (`src/workers/terrain.worker.js`)**:
  - Island heightfields, normals, vertex colors, and palm/bush/rock placement run in a background worker via zero-copy `Transferable` typed arrays—eliminating streaming stutters.
- **Static Harbor Draw-Call Batching (`src/engine/merge.js`)**:
  - Merges ~100 static harbor building/pier/plaza meshes per island down to ~10 batched draw calls while keeping animated elements separate.
- **33 Pre-Baked WebP PBR Textures (`public/textures/`)**:
  - All world textures and Sobel tangent-space normal maps are pre-baked as compressed `.webp` assets (~1.3 MB total)—eliminating startup Canvas2D freezes and 270 KB of inline base64 bloat.
- **Optimized Water & Sand**:
  - Active wake (`wkCount`) and ripple (`wrCount`) early-outs in the ocean fragment shader, fast reflection sky sampling, and a 2.6x lighter deformable beach sand grid (`161x161` using Three.js `r170` partial buffer updates).

## Controls

- `WASD` / `Arrows` — Drive boat or walk on islands
- `Space` — Hydro-Boost / Standing & Running Jump / Mantle & Climb Ledges, Stone Chairs, Rocks & Pier
- `Shift` — Sprint / Call crew ashore to help push beached boat
- `CapsLock` — Toggle Casual Stroll vs. Normal Walk (GTA IV / RDR2 weighted gait)
- `E` — Land / Enter Shop / Board / Tie Rope / Open Chest
- `Q` — Whistle boat to your shoreline
- `K` — Toggle **GTA IV RAGE Grade** vs. **Riviera Clean**
- `G` — Cycle Quality (`Low` / `Med` / `High` / `Ultra` + Auto-DRS)
- `T` — Time of day (`Morning` / `Liberty Sunset` / `Harbor Night` / `Auto`)
- `R` — Live FM Radio · `V` — Waves · `N` — Wind · `C` — Camera · `M` — Mute · `Esc` — Pause
