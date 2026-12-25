# Repository Guidelines — Open Water (RAGE Edition)

- **Repository:** `https://github.com/yr-gitpro/open-water-rage` (public, default branch `main`)
- **Live Site:** `https://yr-gitpro.github.io/open-water-rage/` (GitHub Pages via `.github/workflows/deploy.yml`)
- **Config:** Keep `base: './'` in `vite.config.js` so relative asset paths continue working on GitHub Pages.

## Pull Request & Push Logging Rule (Required on Every Change)
1. **Always use a feature branch and open a Pull Request** (never push directly to `main` unless explicitly asked). Include clear **What changed**, **Why**, and **Verification** notes in the PR description so every change is reviewable on GitHub.
2. Before pushing the branch, prepend a new entry to `CHANGELOG.md` recording:
   - Date and commit/PR title
   - Branch
   - **What changed** (files/behavior added, updated, or removed)
   - **Why** (the reason or goal for the change)
   - Verification notes (build/deploy/perf status as available)
3. Write commit messages with both a concise summary subject and a body explaining **what** changed and **why**.
4. Run `npm run build` locally before pushing code changes (on Windows PowerShell where `npm.ps1` is blocked, use `npm.cmd`).
5. Keep the PR open for review unless the user asks to merge it; note that GitHub Pages deploys from `main` once the PR is merged.

## Character Architecture (Keep Intact Unless Explicitly Requested)
- `src/game/openWater.js`: Online Captain GLB (`readyplayer.me.glb` + retargeted `Xbot.glb`) with original `enhanceCrewMaterial` PBR and waterline wetness (do not add extra hair/collar/cloth meshes).
- `src/engine/humanCharacter.js`:
  1. GTA IV / RDR2 weighted locomotion (`CapsLock` stroll toggle, pivot slowdown, launch lean, braking recoil)
  2. Analytical 2-bone Leg IK + downhill pelvis drop + ankle slope alignment
  3. Environmental awareness (multi-spine wind bracing, wall hand-bracing, gaze tracking)
  4. Standing vs. running countermovement jump (`Space`), 3D standable surfaces (`o.surfaces` + height-aware `resolveCols`), interactive 2-bone Arm IK ledge climb/mantle (`0.42–1.82m`), smooth auto step-up (`0.05–0.46m`), and deep-water swim / rising shoreline climb-out scramble.
