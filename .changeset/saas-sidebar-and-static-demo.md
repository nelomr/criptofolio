---
"@criptofolio/frontend": minor
"@criptofolio/backend": patch
---

- Redesign the frontend shell with a collapsible institutional SaaS sidebar (`AppSidebar`), nested quick-jump navigation, and unified `WorkspaceHeader` across Portfolio, Tax Report, and Settings while preserving all existing tables and business logic.
- Add a zero-backend interactive static demo mode (`VITE_DEMO_MODE=true`) deployed to GitHub Pages with deterministic pre-computed `EUR`/`USD` fixtures, simulated live market ticks, scripted streaming AI Advisor, and Reset Demo control.
- Improve AI Advisor markdown tables with horizontal scroll containers and `DESIGN.md` light-mode styling, remove the redundant legacy AI Assistant tab from Fiscal Report, and link the live demo from `README.md` / `README.es.md`.
- Update the backend `dev` script to `--env-file-if-exists=.env` so local development starts cleanly without a manual `.env` file.
