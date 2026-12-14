-- Migration: 011_price_backfill_attempts.sql
--
-- Persists per-asset asynchronous daily historical price backfill outcomes so
-- read models (fiscal integrity, AI advisor) can distinguish unattempted
-- backfills from exhausted failures without triggering on-read network I/O.

CREATE TABLE IF NOT EXISTS price_backfill_attempts (
    asset_id         TEXT PRIMARY KEY,
    symbol           TEXT NOT NULL,
    range_from       TEXT NOT NULL,
    range_to         TEXT NOT NULL,
    outcome          TEXT NOT NULL CHECK (outcome IN ('failed', 'resolved')),
    attempts         INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    last_attempt_at  TEXT NOT NULL,
    last_error_class TEXT CHECK (
        last_error_class IS NULL
        OR last_error_class IN (
            'RATE_LIMITED',
            'PAIR_UNSUPPORTED',
            'NETWORK_ERROR',
            'EMPTY_SERIES',
            'UNKNOWN_ERROR'
        )
    ),
    updated_at       TEXT NOT NULL,
    CHECK (
        (outcome = 'resolved' AND last_error_class IS NULL)
        OR (outcome = 'failed' AND last_error_class IS NOT NULL)
    )
) STRICT;

CREATE INDEX IF NOT EXISTS idx_price_backfill_attempts_symbol
    ON price_backfill_attempts(symbol);
