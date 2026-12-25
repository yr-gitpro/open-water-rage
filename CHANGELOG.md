# Changelog

Every push to `yr-gitpro/open-water-rage` is logged here with **what** changed and **why**.

---

## 2026-12-25 — Fix pendant lamp cones & Pass 2: living NPCs, skiffs, fish, and shorebirds
- **Branch:** `main`
- **What changed:**
  - `src/engine/props.js`: Removed the hard-edged additive `lampConeG` / `lampConeM` light-ray cone meshes from hanging pendant lamps in the café, boatyard, and bike shop while keeping the glowing bulbs, backlit signs, and warm `shopLight` / `cafeLight` illumination intact (also trims transparent cone overdraw/draw calls).
  - `src/engine/npcs.js`: Added smooth pose damping across barista/mechanic/fisherman phase transitions, subtle weight-shifting hip sway and knee micro-flex on GLB NPCs, deterministic per-island outfit hue/lightness variation, and lightweight scratch-vector 2-bone arm IK targeting the live pitcher, drink cup, wrench, and fishing rod when the player is within `24 m`.
  - `src/engine/wildlife.js`: Upgraded moored skiffs from 2-point to 4-corner wave buoyancy sampling (`bow`/`stern`/`port`/`starboard`), decaying wake sway when the player boat passes within `18 m`, and 10-segment sagging catenary `THREE.Line` mooring ropes tied to the nearest pier starboard iron bollards (updated only when `d < 95 m`, geometry disposed on island unload). Replaced fixed fish ellipses with lightweight 26-fish boids schooling (separation, alignment, cohesion, basin tether, and boat/player evasion) when `dDock < 95 m`.
  - `src/engine/birds.js`: Added occasional beach foraging hops with parabolic vertical arc while perched (grounded to `sandSurfaceY`), smoothly damped wingbeat `action.timeScale` transitions between states, and dynamic turn-rate banking while circling.
- **Why:** Fix the unwanted hard-edged yellow light-ray triangles under pendant lamps shown in testing, and make harbors, wildlife, and NPCs feel naturally alive while staying within the zero-extra-render-pass, zero-extra-`PointLight`, zero-GC-allocation performance budget.
- **Verification:** Local `npm.cmd run build` succeeded in 4.48s (`dist/assets/index-DaVROhun.js` 497.61 kB / 184.13 kB gzip, +2.32 kB gzip vs Pass 1).

## 2026-12-25 — Pass 1: perf-safe graphics, shadows, and physics polish
- **Commit:** `1441cf3`
- **Branch:** `main`
- **What changed:**
  - `src/game/openWater.js`: Tightened on-foot directional shadow frustum from `±24 m` (`far: 96`) to `±12 m` on Low/Med/High and `±16 m` on Ultra (`far: 72`) with `setQuality` sync; repurposed the existing `boatLight` slot as a live bicycle headlamp beam at dusk/night when riding (`distance: 12`); updated `stepBike` to ground `bike.y` and `bike.pitch` at the post-move front/rear wheel midpoint and added subtle sand-skid fishtail wobble; passed existing `sandGrain` callback into `createWildlifeManager`.
  - `src/engine/npcs.js`: Added one shared zero-shadow-cost soft contact-shadow blob decal under every NPC and toggled `castShadow` only on nearby visible GLB NPC meshes (`dist < 22 m`, cached in `npc.glbMeshes`).
  - `src/engine/birds.js`: Added one shared soft contact-shadow blob decal under each shorebird that follows the sand/pier height beneath it, hides in the planar mirror pass, and scales down smoothly with altitude (removed on island unload).
  - `src/engine/wildlife.js`: Aligned beach crabs to the live local sand surface normal using scratch quaternions, added alternating leg-lift gait, smooth defensive crusher-claw raise when fleeing, and fleeing sand puffs via the existing `sandGrain` emitter.
  - `src/engine/humanCharacter.js`: Extended proximity wall hand-bracing in `applyHumanEnvAwareness` from `obb` boxes only to cylindrical/circle colliders (palm trunks, pier pilings, lighthouse base, barrels, boulders).
- **Why:** Higher visual sharpness, grounding, and physical responsiveness across characters, NPCs, wildlife, and the bicycle with zero extra render passes, zero extra `PointLight` shader loops, zero per-frame allocations, and existing character architecture kept intact.
- **Verification:** Local `npm.cmd run build` succeeded in 4.57s (`dist/assets/index-BrASXtOl.js` 491.78 kB / 181.81 kB gzip, +1.42 kB gzip vs baseline).

## 2026-12-25 — Set up push changelog and repo guidelines
- **Commit:** `4b22d37`
- **Branch:** `main`
- **What changed:**
  - Added `CHANGELOG.md` (this file) to keep a chronological record of every push.
  - Added `AGENTS.md` documenting repository rules, push-logging requirements, build/deploy workflow, and character architecture guardrails to keep intact.
- **Why:** Requested ongoing repository management with a clear written record of what changes are made and why on every push.

## 2026-12-25 — Initial commit: Open Water (RAGE Edition)
- **Commit:** `349743d`
- **Branch:** `main`
- **What changed:**
  - Imported all 75 project files from `open-water-rage-github-ready.zip`, including Three.js/Vite source, `public/textures/` pre-baked WebP PBR assets, `scripts/`, `vite.config.js` (`base: './'`), `.github/workflows/deploy.yml`, and generated `package-lock.json`.
  - Created public repository `yr-gitpro/open-water-rage` and enabled GitHub Pages with source set to GitHub Actions (`build_type: workflow`).
- **Why:** Initial publication and live GitHub Pages deployment at `https://yr-gitpro.github.io/open-water-rage/` for browser testing.
- **Verification:** Local `npm install` (0 vulnerabilities) and `npm run build` passed; workflow run `51715535912` passed (`build` 14s, `deploy` 11s); live URL returned `200 OK`.
