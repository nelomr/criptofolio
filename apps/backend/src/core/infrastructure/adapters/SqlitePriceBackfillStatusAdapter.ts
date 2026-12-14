import type { DatabaseSync } from 'node:sqlite';
import {
  PRICE_BACKFILL_ERROR_CLASSES,
  type PriceBackfillErrorClass,
} from '@criptofolio/shared-types';
import type {
  IPriceBackfillStatusPort,
  PriceBackfillAttemptRecord,
  RecordPriceBackfillFailureInput,
  RecordPriceBackfillResolvedInput,
} from '../../domain/ports/IPriceBackfillStatusPort.js';

interface RawPriceBackfillAttemptRow {
  asset_id: string;
  symbol: string;
  range_from: string;
  range_to: string;
  outcome: string;
  attempts: number;
  last_attempt_at: string;
  last_error_class: string | null;
  updated_at: string;
}

function isPriceBackfillErrorClass(value: unknown): value is PriceBackfillErrorClass {
  return (
    typeof value === 'string' &&
    (PRICE_BACKFILL_ERROR_CLASSES as readonly string[]).includes(value)
  );
}

function toDomainRecord(row: RawPriceBackfillAttemptRow): PriceBackfillAttemptRecord {
  const base = {
    assetId: row.asset_id,
    symbol: row.symbol,
    rangeFrom: row.range_from,
    rangeTo: row.range_to,
    lastAttemptAt: row.last_attempt_at,
    updatedAt: row.updated_at,
  };

  if (row.outcome === 'resolved') {
    return {
      ...base,
      outcome: 'resolved',
      attempts: Number(row.attempts),
      lastErrorClass: null,
    };
  }

  if (row.outcome === 'failed') {
    if (!isPriceBackfillErrorClass(row.last_error_class)) {
      throw new Error(
        `price_backfill_attempts.last_error_class holds an unrecognised value for failed row ${row.asset_id}: ${String(row.last_error_class)}`,
      );
    }
    return {
      ...base,
      outcome: 'failed',
      attempts: Number(row.attempts),
      lastErrorClass: row.last_error_class,
    };
  }

  throw new Error(
    `price_backfill_attempts.outcome holds an unrecognised value for row ${row.asset_id}: ${String(row.outcome)}`,
  );
}

/**
 * SqlitePriceBackfillStatusAdapter — SQLite persistence adapter for per-asset price backfill
 * attempt state (`price_backfill_attempts` in the ledger database).
 *
 * Accepts the shared ledger `DatabaseSync` handle directly, mirroring `SQLiteLedgerAdapter` and
 * `SqliteAdvisorRunLogAdapter`. Reads are strictly local and side-effect-free (Rule 8).
 */
export class SqlitePriceBackfillStatusAdapter implements IPriceBackfillStatusPort {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  public async recordFailure(input: RecordPriceBackfillFailureInput): Promise<void> {
    const timestamp = input.attemptedAt ?? new Date().toISOString();

    this.db
      .prepare(
        `
        INSERT INTO price_backfill_attempts (
          asset_id, symbol, range_from, range_to,
          outcome, attempts, last_attempt_at, last_error_class, updated_at
        ) VALUES (?, ?, ?, ?, 'failed', 1, ?, ?, ?)
        ON CONFLICT(asset_id) DO UPDATE SET
          symbol = excluded.symbol,
          range_from = excluded.range_from,
          range_to = excluded.range_to,
          attempts = CASE
            WHEN price_backfill_attempts.outcome = 'failed' THEN price_backfill_attempts.attempts + 1
            ELSE 1
          END,
          outcome = 'failed',
          last_attempt_at = excluded.last_attempt_at,
          last_error_class = excluded.last_error_class,
          updated_at = excluded.updated_at
        `,
      )
      .run(
        input.assetId,
        input.symbol,
        input.rangeFrom,
        input.rangeTo,
        timestamp,
        input.errorClass,
        timestamp,
      );
  }

  public async recordResolved(input: RecordPriceBackfillResolvedInput): Promise<void> {
    const timestamp = input.attemptedAt ?? new Date().toISOString();

    this.db
      .prepare(
        `
        INSERT INTO price_backfill_attempts (
          asset_id, symbol, range_from, range_to,
          outcome, attempts, last_attempt_at, last_error_class, updated_at
        ) VALUES (?, ?, ?, ?, 'resolved', 0, ?, NULL, ?)
        ON CONFLICT(asset_id) DO UPDATE SET
          symbol = excluded.symbol,
          range_from = excluded.range_from,
          range_to = excluded.range_to,
          outcome = 'resolved',
          attempts = 0,
          last_attempt_at = excluded.last_attempt_at,
          last_error_class = NULL,
          updated_at = excluded.updated_at
        `,
      )
      .run(
        input.assetId,
        input.symbol,
        input.rangeFrom,
        input.rangeTo,
        timestamp,
        timestamp,
      );
  }

  public async getAll(): Promise<PriceBackfillAttemptRecord[]> {
    const rows = this.db
      .prepare(
        `SELECT asset_id, symbol, range_from, range_to, outcome, attempts,
                last_attempt_at, last_error_class, updated_at
           FROM price_backfill_attempts
          ORDER BY asset_id ASC`,
      )
      .all() as unknown as RawPriceBackfillAttemptRow[];

    return rows.map(toDomainRecord);
  }
}
