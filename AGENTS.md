# Repository Guidelines — Open Water (RAGE Edition)

- **Repository:** `https://github.com/yr-gitpro/open-water-rage` (public, default branch `main`)
- **Live Site:** `https://yr-gitpro.github.io/open-water-rage/` (GitHub Pages via `.github/workflows/deploy.yml`)
- **Config:** Keep `base: './'` in `vite.config.js` so relative asset paths continue working on GitHub Pages.

## Pull Request & Push Logging Rule (Required on Every Change)
1. **Always use a feature branch and open a Pull Request**, detailing **What changed**, **Why**, and **Verification** notes so every change is clearly documented and reviewable on GitHub.
2. **After opening the PR, automatically merge it into `main`** (squash merge) and watch the GitHub Actions deployment workflow to confirm GitHub Pages updates live — do not pause waiting for manual merge.
3. Before opening the PR, prepend a new entry to `CHANGELOG.md` recording:
   - Date and commit/PR title
   - Branch
   - **What changed** (files/behavior added, updated, or removed)
   - **Why** (the reason or goal for the change)
   - Verification notes (build/deploy/perf status as available)
4. Write commit messages with both a concise summary subject and a body explaining **what** changed and **why**.
5. Run `npm run build` locally before pushing code changes (on Windows PowerShell where `npm.ps1` is blocked, use `npm.cmd`).

## Character Architecture (Keep Intact Unless Explicitly Requested)
- `src/game/openWater.js`: Online Captain GLB (`readyplayer.me.glb` + retargeted `Xbot.glb`) with original `enhanceCrewMaterial` PBR and waterline wetness (do not add extra hair/collar/cloth meshes).
- `src/engine/humanCharacter.js`:
  1. GTA IV / RDR2 weighted locomotion (`CapsLock` stroll toggle, pivot slowdown, launch lean, braking recoil)
  2. Analytical 2-bone Leg IK + downhill pelvis drop + ankle slope alignment
  3. Environmental awareness (multi-spine wind bracing, wall hand-bracing, gaze tracking)
  4. Standing vs. running countermovement jump (`Space`), 3D standable surfaces (`o.surfaces` + height-aware `resolveCols`), interactive 2-bone Arm IK ledge climb/mantle (`0.42–1.82m`), smooth auto step-up (`0.05–0.46m`), and deep-water swim / rising shoreline climb-out scramble.
