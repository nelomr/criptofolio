/**
 * Cost-basis trustworthiness at the DuckDB open-lot boundary:
 * - `fifo_flag_severity.basis_trustworthy` is seeded from `isUntrustworthyBasisFlag`
 *   (false for the 4 UNTRUSTWORTHY_BASIS_FLAGS, true for the remaining 5 FIFO_QUALITY_FLAGS).
 * - `v_open_tax_lots` is a non-materialized view over `v_calculated_tax_lots` filtering to
 *   `status IN ('OPEN', 'PARTIAL')` and projecting boolean `is_basis_trustworthy`.
 * - The FIFO chain (`v_calculated_tax_lots`, `v_calculated_lot_history_events`) stays invariant.
 */

import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import {
  FIFO_QUALITY_FLAGS,
  UNTRUSTWORTHY_BASIS_FLAGS,
  isUntrustworthyBasisFlag,
} from '@criptofolio/shared-types';
import { DuckDbAdapter } from '../../src/adapters/DuckDbAdapter.js';
import { applyMigrations } from '../helpers/migrations.js';

const ACCOUNT = 'acc-trust-test';

interface Fixture {
  readonly sqliteDb: DatabaseSync;
  readonly sqliteDbPath: string;
  readonly duckDbPath: string;
  readonly adapter: DuckDbAdapter;
}

let fixture: Fixture;

beforeAll(async () => {
  const sqliteDbPath = path.join(
    os.tmpdir(),
    `test_ledger_open_lots_trust_${Date.now()}_${Math.random().toString(36).slice(2)}.db`,
  );
  const sqliteDb = new DatabaseSync(sqliteDbPath);
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  applyMigrations(sqliteDb);

  const insertAsset = sqliteDb.prepare(
    'INSERT INTO assets (id, symbol, is_fiat) VALUES (?, ?, ?)',
  );
  for (const [id, isFiat] of [
    ['BTC', 0],
    ['ETH', 0],
    ['SOL', 0],
    ['EUR', 1],
  ] as const) {
    insertAsset.run(id, id, isFiat);
  }

  sqliteDb
    .prepare('INSERT INTO accounts (id, name, type) VALUES (?, ?, ?)')
    .run(ACCOUNT, 'Kraken', 'exchange');

  const insertTx = sqliteDb.prepare(
    `INSERT INTO spot_transactions (
       id, id_hash, account_id, tx_type, asset_in_id, amount_in, asset_out_id, amount_out,
       fee_asset_id, fee_amount, total_fiat, price_fiat, fiat_currency, timestamp, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, 'EUR', ?, 'COMPLETED')`,
  );

  // 1. FIFO lot 1: 1.0 BTC @ 20,000 EUR -> will be fully CLOSED by the 1.5 BTC SELL below
  insertTx.run(
    'tx-fifo-closed',
    'h-fifo-closed',
    ACCOUNT,
    'BUY',
    'BTC',
    '1.0',
    'EUR',
    '20000.00',
    '20000.00',
    '20000.00',
    '2024-01-01T10:00:00Z',
  );

  // 2. FIFO lot 2: 1.0 BTC @ 30,000 EUR -> will become PARTIAL (0.5 remaining) after 1.5 BTC SELL
  insertTx.run(
    'tx-fifo-partial-clean',
    'h-fifo-partial-clean',
    ACCOUNT,
    'BUY',
    'BTC',
    '1.0',
    'EUR',
    '30000.00',
    '30000.00',
    '30000.00',
    '2024-01-02T10:00:00Z',
  );

  // 3. SELL 1.5 BTC @ 40,000 EUR/BTC (60,000 EUR total):
  //    closes lot 1 (+20,000 gain) and consumes 0.5 of lot 2 (+5,000 gain)
  insertTx.run(
    'tx-fifo-sell',
    'h-fifo-sell',
    ACCOUNT,
    'SELL',
    'EUR',
    '60000.00',
    'BTC',
    '1.5',
    '60000.00',
    '40000.00',
    '2024-01-03T10:00:00Z',
  );

  // 4. FIFO lot 3: STAKING 2.0 ETH with no recorded fiat and no market price -> OPEN + MISSING_PRICE
  insertTx.run(
    'tx-fifo-missing-price',
    'h-fifo-missing-price',
    ACCOUNT,
    'STAKING',
    'ETH',
    '2.0',
    null,
    null,
    null,
    null,
    '2024-01-04T10:00:00Z',
  );

  const insertLot = sqliteDb.prepare(
    `INSERT INTO tax_lots (
       id, spot_transaction_id, asset_id, account_id, original_qty, remaining_qty,
       unit_cost_fiat, total_cost_fiat, fiat_currency, acquisition_timestamp,
       exchange_location, status, quality_flag
     ) VALUES (?, ?, 'SOL', ?, '10.0', ?, '50.0', '500.0', 'EUR', ?, 'Kraken', ?, ?)`,
  );

  // 5. External CLOSED lot -> must be omitted from v_open_tax_lots
  insertTx.run(
    'tx-ext-closed',
    'h-ext-closed',
    ACCOUNT,
    'DEPOSIT',
    'SOL',
    '10.0',
    null,
    null,
    null,
    null,
    '2024-02-01T00:00:00Z',
  );
  insertLot.run(
    'lot-ext-closed',
    'tx-ext-closed',
    ACCOUNT,
    '0',
    '2024-02-01T00:00:00Z',
    'CLOSED',
    null,
  );

  // 6. External clean OPEN lot (quality_flag = NULL) -> is_basis_trustworthy = true
  insertTx.run(
    'tx-ext-clean',
    'h-ext-clean',
    ACCOUNT,
    'DEPOSIT',
    'SOL',
    '10.0',
    null,
    null,
    null,
    null,
    '2024-02-02T00:00:00Z',
  );
  insertLot.run(
    'lot-ext-clean',
    'tx-ext-clean',
    ACCOUNT,
    '10.0',
    '2024-02-02T00:00:00Z',
    'OPEN',
    null,
  );

  // 7. External OPEN lots for every single member of the 9-flag FIFO_QUALITY_FLAGS vocabulary
  FIFO_QUALITY_FLAGS.forEach((flag, idx) => {
    const day = String(idx + 3).padStart(2, '0');
    const ts = `2024-02-${day}T00:00:00Z`;
    const txId = `tx-ext-${flag}`;
    insertTx.run(
      txId,
      `h-ext-${flag}`,
      ACCOUNT,
      'DEPOSIT',
      'SOL',
      '10.0',
      null,
      null,
      null,
      null,
      ts,
    );
    insertLot.run(`lot-ext-${flag}`, txId, ACCOUNT, '10.0', ts, 'OPEN', flag);
  });

  const duckDbPath = path.join(
    os.tmpdir(),
    `test_analytical_open_lots_trust_${Date.now()}_${Math.random().toString(36).slice(2)}.duckdb`,
  );
  process.env.MOCK_MODE = 'false';
  process.env.DUCKDB_PATH = duckDbPath;
  const adapter = new DuckDbAdapter();
  await adapter.initialize(sqliteDbPath);
  await adapter.rebuildDerivedChain();

  fixture = { sqliteDb, sqliteDbPath, duckDbPath, adapter };
});

afterAll(() => {
  fixture.sqliteDb.close();
  for (const p of [fixture.sqliteDbPath, fixture.duckDbPath, `${fixture.duckDbPath}.wal`]) {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  delete process.env.DUCKDB_PATH;
});

describe('fifo_flag_severity and v_open_tax_lots cost-basis trustworthiness', () => {
  it('seeds fifo_flag_severity.basis_trustworthy from UNTRUSTWORTHY_BASIS_FLAGS for all 9 quality flags', async () => {
    const rows = await fixture.adapter.queryMany<{
      quality_flag: string;
      basis_trustworthy: boolean;
    }>('SELECT quality_flag, basis_trustworthy FROM fifo_flag_severity ORDER BY quality_flag;');

    expect(rows).toHaveLength(FIFO_QUALITY_FLAGS.length);
    for (const row of rows) {
      expect(row.basis_trustworthy, `${row.quality_flag} basis_trustworthy`).toBe(
        !isUntrustworthyBasisFlag(row.quality_flag),
      );
    }

    const untrustedRows = rows.filter((r) => !r.basis_trustworthy).map((r) => r.quality_flag).sort();
    expect(untrustedRows).toEqual([...UNTRUSTWORTHY_BASIS_FLAGS].sort());
  });

  it('publishes v_open_tax_lots as a non-materialized view without m_open_tax_lots', async () => {
    const views = (
      await fixture.adapter.queryMany<{ view_name: string }>(
        "SELECT view_name FROM duckdb_views() WHERE schema_name = 'main';",
      )
    ).map((r) => r.view_name);
    const tables = (
      await fixture.adapter.queryMany<{ table_name: string }>(
        "SELECT table_name FROM duckdb_tables() WHERE schema_name = 'main';",
      )
    ).map((r) => r.table_name);

    expect(views).toContain('v_open_tax_lots');
    expect(views).not.toContain('v_open_tax_lots__def');
    expect(tables).not.toContain('m_open_tax_lots');
  });

  it('excludes CLOSED lots and partitions OPEN/PARTIAL lots by is_basis_trustworthy', async () => {
    const rows = await fixture.adapter.queryMany<{
      spot_transaction_id: string;
      status: string;
      quality_flag: string | null;
      is_basis_trustworthy: boolean;
    }>(
      'SELECT spot_transaction_id, status, quality_flag, is_basis_trustworthy FROM v_open_tax_lots ORDER BY acquisition_timestamp;',
    );

    const byTx = new Map(rows.map((r) => [r.spot_transaction_id, r]));

    // CLOSED lots (both FIFO-derived and external) must be excluded
    expect(byTx.has('tx-fifo-closed')).toBe(false);
    expect(byTx.has('tx-ext-closed')).toBe(false);

    // Clean PARTIAL and OPEN lots must report is_basis_trustworthy = true
    expect(byTx.get('tx-fifo-partial-clean')).toMatchObject({
      status: 'PARTIAL',
      quality_flag: null,
      is_basis_trustworthy: true,
    });
    expect(byTx.get('tx-ext-clean')).toMatchObject({
      status: 'OPEN',
      quality_flag: null,
      is_basis_trustworthy: true,
    });

    // FIFO-derived MISSING_PRICE lot must report is_basis_trustworthy = false
    expect(byTx.get('tx-fifo-missing-price')).toMatchObject({
      status: 'OPEN',
      quality_flag: 'MISSING_PRICE',
      is_basis_trustworthy: false,
    });

    // Every one of the 9 FIFO_QUALITY_FLAGS on open lots must match !isUntrustworthyBasisFlag
    for (const flag of FIFO_QUALITY_FLAGS) {
      const lot = byTx.get(`tx-ext-${flag}`);
      expect(lot, `open lot for ${flag} must exist`).toBeDefined();
      expect(lot?.is_basis_trustworthy, `${flag} is_basis_trustworthy`).toBe(
        !isUntrustworthyBasisFlag(flag),
      );
    }
  });

  it('preserves FIFO lot ordering, matches, and realized gains in v_calculated_tax_lots and v_calculated_lot_history_events', async () => {
    const btcLots = await fixture.adapter.queryMany<{
      spot_transaction_id: string;
      remaining_qty: string;
      status: string;
    }>(
      "SELECT spot_transaction_id, remaining_qty, status FROM v_calculated_tax_lots WHERE asset_id = 'BTC' ORDER BY acquisition_timestamp;",
    );

    expect(btcLots).toHaveLength(2);
    expect(btcLots[0]).toMatchObject({
      spot_transaction_id: 'tx-fifo-closed',
      status: 'CLOSED',
    });
    expect(Number(btcLots[0]?.remaining_qty)).toBe(0);
    expect(btcLots[1]).toMatchObject({
      spot_transaction_id: 'tx-fifo-partial-clean',
      status: 'PARTIAL',
    });
    expect(Number(btcLots[1]?.remaining_qty)).toBe(0.5);

    const events = await fixture.adapter.queryMany<{
      amount_from_lot: string;
      gain_loss_fiat: string;
      is_taxable: number;
    }>(
      "SELECT amount_from_lot, gain_loss_fiat, is_taxable FROM v_calculated_lot_history_events WHERE asset_symbol = 'BTC' ORDER BY id;",
    );

    expect(events).toHaveLength(2);
    const totalGain = events.reduce((acc, ev) => acc + Number(ev.gain_loss_fiat), 0);
    // 1.0 * (40,000 - 20,000) + 0.5 * (40,000 - 30,000) = 20,000 + 5,000 = 25,000
    expect(totalGain).toBe(25000);
    expect(events.every((ev) => ev.is_taxable === 1)).toBe(true);
  });
});
