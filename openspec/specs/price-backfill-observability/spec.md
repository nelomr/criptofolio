# Price Backfill Observability Specification

## Purpose

Durable per-asset observability for asynchronous daily historical price backfill attempts so downstream read models can distinguish unattempted backfills from exhausted failures without on-read network fetches.

## Requirements

### Requirement: Persisted Per-Asset Backfill Attempt Store

The system SHALL persist price-backfill attempt state in SQLite as the source of truth using a `STRICT` table `price_backfill_attempts` keyed on `asset_id` (`asset_id TEXT PRIMARY KEY`, `symbol`, `range_from`, `range_to`, `outcome`, `attempts`, `last_attempt_at`, `last_error_class`, `updated_at`). Persistence SHALL be accessed exclusively through domain port `IPriceBackfillStatusPort` and its adapter `SqlitePriceBackfillStatusAdapter`. `outcome` SHALL be constrained to `'failed'` or `'resolved'`. `last_error_class` SHALL be `NULL` when `outcome = 'resolved'` and a member of `PRICE_BACKFILL_ERROR_CLASSES` (`'RATE_LIMITED'`, `'PAIR_UNSUPPORTED'`, `'NETWORK_ERROR'`, `'EMPTY_SERIES'`, `'UNKNOWN_ERROR'`) when `outcome = 'failed'`.

#### Scenario: Persistence schema enforces STRICT typing and outcome invariants
- **GIVEN** the SQLite ledger database with migration `price_backfill_attempts` applied
- **WHEN** a caller attempts to insert an invalid `outcome`, an unrecognized `last_error_class`, or a non-conforming column type
- **THEN** SQLite MUST reject the write at the persistence boundary

#### Scenario: Read query exposes persisted backfill attempts without network I/O
- **GIVEN** `price_backfill_attempts` contains persisted records for tracked assets
- **WHEN** a read model queries `IPriceBackfillStatusPort`
- **THEN** the port MUST return the persisted attempt records from local SQLite keyed for lookup by `asset_id` and `symbol`
- **AND** it MUST NOT trigger synchronous network requests or mutate ingestion state

### Requirement: Backfill Outcome Recording During Daily Price Ingestion

`IngestDailyPricesUseCase` SHALL classify per-asset ingestion outcomes and persist them through `IPriceBackfillStatusPort` rather than only logging errors. Existing retry and backoff policies SHALL NOT be altered.

#### Scenario: Exhausted retries record a classified failure and increment consecutive attempts
- **GIVEN** a tracked asset whose backfill fetch fails after exhausting retries with HTTP 429 (`RATE_LIMITED`), unsupported pair (`PAIR_UNSUPPORTED`), transport failure (`NETWORK_ERROR`), or unexpected persistence error (`UNKNOWN_ERROR`)
- **WHEN** `IngestDailyPricesUseCase` handles the per-asset failure
- **THEN** it MUST upsert `outcome = 'failed'` with `last_error_class`, `range_from`, `range_to`, and `last_attempt_at`
- **AND** it MUST set `attempts = 1` when no prior `'failed'` record exists or increment `attempts` by `1` on consecutive failures

#### Scenario: Up-to-date zero-candle run is not recorded as a failure
- **GIVEN** a tracked asset whose computed backfill window has `fromDate === today` (UTC)
- **WHEN** the market-data provider returns `0` candles
- **THEN** `IngestDailyPricesUseCase` MUST treat the asset as already up to date
- **AND** it MUST NOT record a failure, increment `attempts`, or set `needs_recalculation = 'true'`

#### Scenario: Historical-gap zero-candle run is recorded as EMPTY_SERIES
- **GIVEN** a tracked asset whose computed backfill window has `fromDate < today` (UTC)
- **WHEN** the market-data provider returns `0` candles
- **THEN** `IngestDailyPricesUseCase` MUST record `outcome = 'failed'` with `last_error_class = 'EMPTY_SERIES'`
- **AND** it MUST increment consecutive `attempts`

#### Scenario: Successful price ingestion records resolved and marks recalculation needed
- **GIVEN** a tracked asset with or without a prior `'failed'` backfill record
- **WHEN** `IngestDailyPricesUseCase` persists one or more new historical price candles to Parquet
- **THEN** it MUST upsert `outcome = 'resolved'` with `attempts = 0`, `last_error_class = NULL`, updated `last_attempt_at`, and the ingested range
- **AND** it MUST set `needs_recalculation = 'true'` so stale materialized `MISSING_PRICE` tax lots are flagged for rebuild
