import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations } from '@criptofolio/database';
import { SqlitePriceBackfillStatusAdapter } from '../SqlitePriceBackfillStatusAdapter.js';

interface RawBackfillRow {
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

describe('SqlitePriceBackfillStatusAdapter', () => {
  let db: DatabaseSync;
  let adapter: SqlitePriceBackfillStatusAdapter;

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    applyMigrations(db);
    adapter = new SqlitePriceBackfillStatusAdapter(db);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  function readRawRow(assetId: string): RawBackfillRow | undefined {
    return db
      .prepare('SELECT * FROM price_backfill_attempts WHERE asset_id = ?')
      .get(assetId) as RawBackfillRow | undefined;
  }

  it('returns an empty list when no backfill attempts have been recorded', async () => {
    await expect(adapter.getAll()).resolves.toEqual([]);
  });

  it('records an initial failed attempt with attempts = 1 and error classification', async () => {
    await adapter.recordFailure({
      assetId: 'asset-hbar',
      symbol: 'HBAR',
      rangeFrom: '2020-01-01',
      rangeTo: '2025-02-01',
      errorClass: 'PAIR_UNSUPPORTED',
      attemptedAt: '2025-02-01T10:00:00.000Z',
    });

    const records = await adapter.getAll();
    expect(records).toEqual([
      {
        assetId: 'asset-hbar',
        symbol: 'HBAR',
        rangeFrom: '2020-01-01',
        rangeTo: '2025-02-01',
        outcome: 'failed',
        attempts: 1,
        lastAttemptAt: '2025-02-01T10:00:00.000Z',
        lastErrorClass: 'PAIR_UNSUPPORTED',
        updatedAt: '2025-02-01T10:00:00.000Z',
      },
    ]);
  });

  it('atomically increments consecutive attempts on repeated failures for the same asset_id', async () => {
    await adapter.recordFailure({
      assetId: 'asset-hbar',
      symbol: 'HBAR',
      rangeFrom: '2020-01-01',
      rangeTo: '2025-02-01',
      errorClass: 'RATE_LIMITED',
      attemptedAt: '2025-02-01T10:00:00.000Z',
    });
    await adapter.recordFailure({
      assetId: 'asset-hbar',
      symbol: 'HBAR',
      rangeFrom: '2020-01-01',
      rangeTo: '2025-02-02',
      errorClass: 'NETWORK_ERROR',
      attemptedAt: '2025-02-02T10:00:00.000Z',
    });
    await adapter.recordFailure({
      assetId: 'asset-hbar',
      symbol: 'HBAR',
      rangeFrom: '2020-01-01',
      rangeTo: '2025-02-03',
      errorClass: 'PAIR_UNSUPPORTED',
      attemptedAt: '2025-02-03T10:00:00.000Z',
    });

    const records = await adapter.getAll();
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({
      assetId: 'asset-hbar',
      symbol: 'HBAR',
      rangeFrom: '2020-01-01',
      rangeTo: '2025-02-03',
      outcome: 'failed',
      attempts: 3,
      lastAttemptAt: '2025-02-03T10:00:00.000Z',
      lastErrorClass: 'PAIR_UNSUPPORTED',
      updatedAt: '2025-02-03T10:00:00.000Z',
    });
  });

  it('resets attempts to 0 and last_error_class to SQL NULL when recordResolved is called after failures', async () => {
    await adapter.recordFailure({
      assetId: 'asset-btc',
      symbol: 'BTC',
      rangeFrom: '2024-01-01',
      rangeTo: '2025-02-01',
      errorClass: 'RATE_LIMITED',
      attemptedAt: '2025-02-01T10:00:00.000Z',
    });
    await adapter.recordFailure({
      assetId: 'asset-btc',
      symbol: 'BTC',
      rangeFrom: '2024-01-01',
      rangeTo: '2025-02-02',
      errorClass: 'RATE_LIMITED',
      attemptedAt: '2025-02-02T10:00:00.000Z',
    });

    await adapter.recordResolved({
      assetId: 'asset-btc',
      symbol: 'BTC',
      rangeFrom: '2024-01-01',
      rangeTo: '2025-02-03',
      attemptedAt: '2025-02-03T10:00:00.000Z',
    });

    const raw = readRawRow('asset-btc');
    expect(raw?.outcome).toBe('resolved');
    expect(raw?.attempts).toBe(0);
    expect(raw?.last_error_class).toBeNull();

    const records = await adapter.getAll();
    expect(records).toEqual([
      {
        assetId: 'asset-btc',
        symbol: 'BTC',
        rangeFrom: '2024-01-01',
        rangeTo: '2025-02-03',
        outcome: 'resolved',
        attempts: 0,
        lastAttemptAt: '2025-02-03T10:00:00.000Z',
        lastErrorClass: null,
        updatedAt: '2025-02-03T10:00:00.000Z',
      },
    ]);
  });

  it('starts consecutive attempts back at 1 when a resolved asset subsequently fails', async () => {
    await adapter.recordResolved({
      assetId: 'asset-eth',
      symbol: 'ETH',
      rangeFrom: '2024-01-01',
      rangeTo: '2025-02-01',
      attemptedAt: '2025-02-01T10:00:00.000Z',
    });

    await adapter.recordFailure({
      assetId: 'asset-eth',
      symbol: 'ETH',
      rangeFrom: '2025-02-02',
      rangeTo: '2025-02-05',
      errorClass: 'EMPTY_SERIES',
      attemptedAt: '2025-02-05T10:00:00.000Z',
    });

    const records = await adapter.getAll();
    expect(records).toHaveLength(1);
    expect(records[0]?.outcome).toBe('failed');
    expect(records[0]?.attempts).toBe(1);
    expect(records[0]?.lastErrorClass).toBe('EMPTY_SERIES');
  });

  it('defaults attemptedAt to a valid ISO timestamp when omitted and never performs network I/O on read', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    await adapter.recordFailure({
      assetId: 'asset-sol',
      symbol: 'SOL',
      rangeFrom: '2024-01-01',
      rangeTo: '2025-02-01',
      errorClass: 'UNKNOWN_ERROR',
    });

    const records = await adapter.getAll();
    expect(records).toHaveLength(1);
    expect(records[0]?.lastAttemptAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
