/**
 * migration_011_price_backfill_attempts — Verifies the SQLite STRICT table for durable
 * per-asset price-backfill attempt observability: outcome/error-class CHECK constraints,
 * non-negative attempts, STRICT column typing, symbol index, and additive-only migration.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { applyMigrations, readMigration, MIGRATIONS_DIR } from '../helpers/migrations.js';

const MIGRATION_011 = '011_price_backfill_attempts.sql';

const ERROR_CLASSES = [
  'RATE_LIMITED',
  'PAIR_UNSUPPORTED',
  'NETWORK_ERROR',
  'EMPTY_SERIES',
  'UNKNOWN_ERROR',
] as const;

interface TableDefRow {
  sql: string | null;
}

function tableDefinition(db: DatabaseSync, table: string): string | null {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table) as TableDefRow | undefined;
  return row?.sql ?? null;
}

function insertAttempt(
  db: DatabaseSync,
  overrides: Partial<{
    assetId: string;
    symbol: string;
    rangeFrom: string;
    rangeTo: string;
    outcome: string;
    attempts: unknown;
    lastAttemptAt: string;
    lastErrorClass: string | null;
    updatedAt: string;
  }> = {},
): void {
  const outcome = overrides.outcome ?? 'failed';
  const lastErrorClass =
    'lastErrorClass' in overrides
      ? overrides.lastErrorClass
      : outcome === 'failed'
        ? 'NETWORK_ERROR'
        : null;

  db.prepare(
    `INSERT INTO price_backfill_attempts
       (asset_id, symbol, range_from, range_to, outcome, attempts, last_attempt_at, last_error_class, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    overrides.assetId ?? 'asset-btc',
    overrides.symbol ?? 'BTC',
    overrides.rangeFrom ?? '2025-01-01',
    overrides.rangeTo ?? '2025-12-31',
    outcome,
    (overrides.attempts ?? (outcome === 'failed' ? 1 : 0)) as number,
    overrides.lastAttemptAt ?? '2026-01-15T12:00:00.000Z',
    lastErrorClass ?? null,
    overrides.updatedAt ?? '2026-01-15T12:00:00.000Z',
  );
}

describe('011_price_backfill_attempts migration', () => {
  let dbPath: string;
  let db: DatabaseSync;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `test_mig011_${process.pid}_${Date.now()}_${Math.random()}.db`);
    db = new DatabaseSync(dbPath);
    db.exec('PRAGMA foreign_keys = ON;');
  });

  afterEach(() => {
    db.close();
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  });

  it('exists on disk and is discovered by the runner', () => {
    expect(fs.existsSync(path.join(MIGRATIONS_DIR, MIGRATION_011))).toBe(true);
  });

  it('applies cleanly on top of 010, records itself, and creates table + symbol index', () => {
    applyMigrations(db);

    const migrationRows = db
      .prepare('SELECT filename FROM _schema_migrations WHERE filename = ?')
      .all(MIGRATION_011) as { filename: string }[];
    expect(migrationRows).toHaveLength(1);

    const tableRow = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'price_backfill_attempts'")
      .get();
    expect(tableRow).toBeDefined();

    const indexRow = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_price_backfill_attempts_symbol'",
      )
      .get();
    expect(indexRow).toBeDefined();
  });

  it('declares price_backfill_attempts as a STRICT table', () => {
    applyMigrations(db);
    const def = tableDefinition(db, 'price_backfill_attempts');
    expect(def).not.toBeNull();
    expect(def).toMatch(/\bSTRICT\b/);
  });

  describe('CHECK constraints and STRICT typing', () => {
    beforeEach(() => {
      applyMigrations(db);
    });

    it('admits a valid resolved row with NULL last_error_class and attempts = 0', () => {
      expect(() =>
        insertAttempt(db, {
          assetId: 'asset-eth',
          symbol: 'ETH',
          outcome: 'resolved',
          attempts: 0,
          lastErrorClass: null,
        }),
      ).not.toThrow();
    });

    it.each(ERROR_CLASSES)('admits a valid failed row with last_error_class = %s', (errorClass) => {
      expect(() =>
        insertAttempt(db, {
          assetId: `asset-${errorClass}`,
          symbol: 'SOL',
          outcome: 'failed',
          attempts: 2,
          lastErrorClass: errorClass,
        }),
      ).not.toThrow();
    });

    it('rejects an invalid outcome outside (failed, resolved)', () => {
      expect(() => insertAttempt(db, { outcome: 'pending', lastErrorClass: null })).toThrow();
      expect(() => insertAttempt(db, { outcome: 'succeeded', lastErrorClass: null })).toThrow();
    });

    it('rejects negative attempts', () => {
      expect(() => insertAttempt(db, { outcome: 'failed', attempts: -1 })).toThrow();
    });

    it('rejects an unrecognized last_error_class', () => {
      expect(() =>
        insertAttempt(db, { outcome: 'failed', lastErrorClass: 'UNSUPPORTED_PAIR' }),
      ).toThrow();
      expect(() =>
        insertAttempt(db, { outcome: 'failed', lastErrorClass: 'BOGUS_ERROR' }),
      ).toThrow();
    });

    it('rejects non-conforming STRICT column types (e.g. string in INTEGER attempts)', () => {
      expect(() =>
        insertAttempt(db, { outcome: 'failed', attempts: 'not-an-integer' }),
      ).toThrow();
    });

    it('enforces outcome/last_error_class consistency', () => {
      expect(() =>
        insertAttempt(db, { outcome: 'resolved', attempts: 0, lastErrorClass: 'NETWORK_ERROR' }),
      ).toThrow();
      expect(() =>
        insertAttempt(db, { outcome: 'failed', attempts: 1, lastErrorClass: null }),
      ).toThrow();
    });
  });

  describe('additive-only (leaves existing tables untouched)', () => {
    it('leaves every table definition from 001-010 byte-identical and contains no ALTER TABLE', () => {
      const sql = readMigration(MIGRATION_011);
      expect(sql).not.toMatch(/ALTER\s+TABLE/i);

      const before = new DatabaseSync(':memory:');
      before.exec('PRAGMA foreign_keys = ON;');
      for (const file of [
        '001_vault_schema.sql',
        '002_ledger_schema.sql',
        '003_currency_schema.sql',
        '004_fifo_traceability.sql',
        '005_nullable_fiat_magnitudes.sql',
        '006_fx_conversion_provenance.sql',
        '007_futures_collateral_movements.sql',
        '008_spot_transaction_overrides.sql',
        '009_ai_advisor_runs.sql',
        '010_nullable_advisor_execution_profile.sql',
      ]) {
        before.exec(readMigration(file));
      }
      const beforeTables = before
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name != '_schema_migrations'")
        .all() as { name: string; sql: string }[];
      before.close();

      applyMigrations(db);
      for (const table of beforeTables) {
        expect(tableDefinition(db, table.name), table.name).toBe(table.sql);
      }
    });
  });
});
