# Changelog

Every push to `yr-gitpro/open-water-rage` is logged here with **what** changed and **why**.

---

## 2026-12-25 — Set up push changelog and repo guidelines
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
