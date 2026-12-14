/**
 * IPriceBackfillStatusPort — Domain Port for per-asset price backfill attempt observability.
 *
 * DOMAIN ISOLATION RULE: No external library or infrastructure imports allowed here.
 * Persists and reads asynchronous historical price backfill attempt outcomes so read models
 * (`GetFiscalIntegrityUseCase`, AI Advisor) can distinguish pending backfills from exhausted
 * failures without triggering on-read network requests.
 */
import type { PriceBackfillErrorClass } from '@criptofolio/shared-types';

export interface RecordPriceBackfillFailureInput {
  assetId: string;
  symbol: string;
  rangeFrom: string;
  rangeTo: string;
  errorClass: PriceBackfillErrorClass;
  attemptedAt?: string;
}

export interface RecordPriceBackfillResolvedInput {
  assetId: string;
  symbol: string;
  rangeFrom: string;
  rangeTo: string;
  attemptedAt?: string;
}

interface BasePriceBackfillAttemptRecord {
  assetId: string;
  symbol: string;
  rangeFrom: string;
  rangeTo: string;
  lastAttemptAt: string;
  updatedAt: string;
}

export type PriceBackfillAttemptRecord =
  | (BasePriceBackfillAttemptRecord & {
      outcome: 'failed';
      attempts: number;
      lastErrorClass: PriceBackfillErrorClass;
    })
  | (BasePriceBackfillAttemptRecord & {
      outcome: 'resolved';
      attempts: number;
      lastErrorClass: null;
    });

export interface IPriceBackfillStatusPort {
  /**
   * Atomically upserts a failed backfill attempt on `asset_id`, incrementing consecutive
   * `attempts` (`1` on first failure or after `'resolved'`, `attempts + 1` on consecutive failures).
   */
  recordFailure(input: RecordPriceBackfillFailureInput): Promise<void>;

  /**
   * Upserts a resolved backfill attempt on `asset_id`, resetting `attempts = 0` and
   * clearing `last_error_class = NULL`.
   */
  recordResolved(input: RecordPriceBackfillResolvedInput): Promise<void>;

  /**
   * Pure local read of all persisted per-asset backfill attempt records (zero network I/O).
   */
  getAll(): Promise<PriceBackfillAttemptRecord[]>;
}
