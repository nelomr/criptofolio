# Changelog

All notable changes to **Criptofolio** are documented here.
Format follows [Conventional Commits](https://www.conventionalcommits.org) and [Semantic Versioning](https://semver.org).

## [0.4.0](https://github.com/nelomr/criptofolio/releases/tag/v0.4.0) (2026-12-14)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.4.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0
  - @criptofolio/core-domain@0.1.2

### ⚙️ Backend (`@criptofolio/backend` @ 0.3.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/database@0.2.0
  - @criptofolio/shared-types@0.3.0
  - @criptofolio/core-domain@0.1.2

### 🧠 Core Domain (`@criptofolio/core-domain` @ 0.1.2)

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0

### 🗄️ Database (`@criptofolio/database` @ 0.2.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0

### 📦 Shared Types (`@criptofolio/shared-types` @ 0.3.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.


## [0.3.0](https://github.com/nelomr/criptofolio/releases/tag/v0.3.0) (2026-12-09)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.3.0)

**Minor Changes**

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0
  - @criptofolio/core-domain@0.1.1

### ⚙️ Backend (`@criptofolio/backend` @ 0.2.0)

**Minor Changes**

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0
  - @criptofolio/core-domain@0.1.1
  - @criptofolio/database@0.1.1

### 🧠 Core Domain (`@criptofolio/core-domain` @ 0.1.1)

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0

### 🗄️ Database (`@criptofolio/database` @ 0.1.1)

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0

### 📦 Shared Types (`@criptofolio/shared-types` @ 0.2.0)

**Minor Changes**

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.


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
