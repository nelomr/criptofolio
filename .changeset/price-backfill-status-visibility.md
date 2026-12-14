---
"@criptofolio/database": minor
"@criptofolio/shared-types": minor
"@criptofolio/backend": minor
"@criptofolio/frontend": minor
---

Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

- Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
- Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
- Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
- Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.
