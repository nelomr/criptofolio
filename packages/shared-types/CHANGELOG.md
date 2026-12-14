# @criptofolio/shared-types

## 0.3.0

### Minor Changes

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

## 0.2.0

### Minor Changes

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.

## 0.1.0

Initial public release.
