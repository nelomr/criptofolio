# Changelog

All notable changes to **Criptofolio** are documented here.
Format follows [Conventional Commits](https://www.conventionalcommits.org) and [Semantic Versioning](https://semver.org).

## [0.2.0](https://github.com/nelomr/criptofolio/releases/tag/v0.2.0) (2026-12-08)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.2.0)

**Minor Changes**

- [`67c8c04`](https://github.com/nelomr/criptofolio/commit/67c8c04f685a07b02dfa39b70877de354e344acb) Thanks [@nelomr](https://github.com/nelomr)! - - Redesign the frontend shell with a collapsible institutional SaaS sidebar (`AppSidebar`), nested quick-jump navigation, and unified `WorkspaceHeader` across Portfolio, Tax Report, and Settings while preserving all existing tables and business logic.
  - Add a zero-backend interactive static demo mode (`VITE_DEMO_MODE=true`) deployed to GitHub Pages with deterministic pre-computed `EUR`/`USD` fixtures, simulated live market ticks, scripted streaming AI Advisor, and Reset Demo control.
  - Improve AI Advisor markdown tables with horizontal scroll containers and `DESIGN.md` light-mode styling, remove the redundant legacy AI Assistant tab from Fiscal Report, and link the live demo from `README.md` / `README.es.md`.
  - Update the backend `dev` script to `--env-file-if-exists=.env` so local development starts cleanly without a manual `.env` file.

### ⚙️ Backend (`@criptofolio/backend` @ 0.1.1)

**Patch Changes**

- [`67c8c04`](https://github.com/nelomr/criptofolio/commit/67c8c04f685a07b02dfa39b70877de354e344acb) Thanks [@nelomr](https://github.com/nelomr)! - - Redesign the frontend shell with a collapsible institutional SaaS sidebar (`AppSidebar`), nested quick-jump navigation, and unified `WorkspaceHeader` across Portfolio, Tax Report, and Settings while preserving all existing tables and business logic.
  - Add a zero-backend interactive static demo mode (`VITE_DEMO_MODE=true`) deployed to GitHub Pages with deterministic pre-computed `EUR`/`USD` fixtures, simulated live market ticks, scripted streaming AI Advisor, and Reset Demo control.
  - Improve AI Advisor markdown tables with horizontal scroll containers and `DESIGN.md` light-mode styling, remove the redundant legacy AI Assistant tab from Fiscal Report, and link the live demo from `README.md` / `README.es.md`.
  - Update the backend `dev` script to `--env-file-if-exists=.env` so local development starts cleanly without a manual `.env` file.


## 0.1.0

Initial public release.
