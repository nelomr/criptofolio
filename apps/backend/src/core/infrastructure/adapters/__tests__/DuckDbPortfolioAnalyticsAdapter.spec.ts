import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DuckDbAdapter, applyMigrations } from '@criptofolio/database';
import { DuckDbPortfolioAnalyticsAdapter } from '../DuckDbPortfolioAnalyticsAdapter';



describe('DuckDbPortfolioAnalyticsAdapter', () => {
  let sqlitePath: string;
  let sqliteDb: DatabaseSync;
  let duckDb: DuckDbAdapter;
  let adapter: DuckDbPortfolioAnalyticsAdapter;

  beforeEach(async () => {
    sqlitePath = path.join(
      os.tmpdir(),
      `test_ledger_analytics_${Date.now()}.db`,
    );
    sqliteDb = new DatabaseSync(sqlitePath);
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
    // The full migration set, not a hand-picked prefix: the FIFO views bind against the current
    // ledger schema, and a partially-migrated ledger is not a schema the adapters support. Three
    // fixtures had to be converted mid-change after queries reached a column that arrives in 006.
    applyMigrations(sqliteDb);

    process.env.MOCK_MODE = 'false';
    process.env.DUCKDB_PATH = ':memory:';
    process.env.PARQUET_DATA_PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'analytics-prices-'));
    duckDb = new DuckDbAdapter();
    await duckDb.initialize(sqlitePath);

    adapter = new DuckDbPortfolioAnalyticsAdapter(duckDb);
  });

  afterEach(() => {
    sqliteDb.close();
    if (fs.existsSync(sqlitePath)) {
      fs.unlinkSync(sqlitePath);
    }
  });

  it('[Strict TDD] should calculate holdings snapshot with live prices and unrealized PnL', async () => {
    // Seed assets, accounts, and spot tx
    sqliteDb
      .prepare("INSERT INTO assets (id, symbol) VALUES ('ETH', 'ETH')")
      .run();
    sqliteDb
      .prepare(
        "INSERT INTO accounts (id, name, type) VALUES ('acc-1', 'Binance', 'exchange')",
      )
      .run();
    sqliteDb
      .prepare(
        `
      INSERT INTO spot_transactions (id, id_hash, account_id, tx_type, asset_in_id, amount_in, total_fiat, price_fiat, timestamp, status)
      VALUES ('tx-1', 'h1', 'acc-1', 'BUY', 'ETH', '2.0', '3000.00', '1500.00', '2023-01-01T10:00:00Z', 'COMPLETED')
    `,
      )
      .run();

    // Seed materialized tax lot
    sqliteDb
      .prepare(
        `
      INSERT INTO tax_lots (id, spot_transaction_id, asset_id, account_id, original_qty, remaining_qty, unit_cost_fiat, total_cost_fiat, fiat_currency, acquisition_timestamp, exchange_location, status)
      VALUES ('lot-1', 'tx-1', 'ETH', 'acc-1', '2.000000000000000000', '2.000000000000000000', '1500.000000000000000000', '3000.000000000000000000', 'EUR', '2023-01-01T10:00:00Z', 'Binance', 'OPEN')
    `,
      )
      .run();

    await duckDb.execute(
      `INSERT INTO _price_seed (symbol, close, date, currency) VALUES ('ETH', 2000, DATE '2023-06-01', 'EUR')`,
    );
    await duckDb.rebuildDerivedChain();

    // Call adapter
    const snapshots = await adapter.getHoldingsSnapshot('acc-1', 'EUR');

    expect(snapshots).toHaveLength(1);
    const eth = snapshots[0];
    expect(eth.symbol).toBe('ETH');
    expect(Number(eth.totalQty)).toBe(2);
    expect(Number(eth.trustedQty)).toBe(2);
    expect(Number(eth.avgUnitCost)).toBe(1500);
    expect(Number(eth.totalCostFiat)).toBe(3000);
    expect(Number(eth.currentValueFiat)).toBe(4000);
    expect(Number(eth.trustedValueFiat)).toBe(4000);
    expect(Number(eth.unrealizedPnlFiat)).toBe(1000);
    expect(eth.basisTrust).toEqual({ kind: 'TRUSTED' });
    expect(eth.currency).toBe('EUR');
    expect(eth.portfolioLocations).toBeDefined();
    expect(eth.portfolioLocations).toContain('Binance');
  });

  it('computes PARTIAL holding figures strictly over trustworthy open lots while keeping full currentValueFiat', async () => {
    sqliteDb.exec(`
      INSERT INTO assets (id, symbol) VALUES ('BTC', 'BTC');
      INSERT INTO accounts (id, name, type) VALUES ('acc-1', 'Binance', 'exchange');

      INSERT INTO spot_transactions
        (id, id_hash, account_id, tx_type, asset_in_id, amount_in, total_fiat, price_fiat, fiat_currency, timestamp, status)
      VALUES
        ('tx-clean', 'h-clean', 'acc-1', 'DEPOSIT', 'BTC', '1.0', '50000.00', '50000.00', 'EUR', '2024-01-01T10:00:00Z', 'COMPLETED'),
        ('tx-flag',  'h-flag',  'acc-1', 'DEPOSIT', 'BTC', '1.0', '0',        '0',        'EUR', '2024-01-02T10:00:00Z', 'COMPLETED');

      INSERT INTO tax_lots
        (id, spot_transaction_id, asset_id, account_id, original_qty, remaining_qty,
         unit_cost_fiat, total_cost_fiat, fiat_currency, acquisition_timestamp, exchange_location,
         status, quality_flag)
      VALUES
        ('lot-clean', 'tx-clean', 'BTC', 'acc-1', '1.0', '1.0', '50000.00', '50000.00', 'EUR',
         '2024-01-01T10:00:00Z', 'Binance', 'OPEN', NULL),
        ('lot-flag',  'tx-flag',  'BTC', 'acc-1', '1.0', '1.0', '0.00',     '0.00',     'EUR',
         '2024-01-02T10:00:00Z', 'Binance', 'OPEN', 'MISSING_PRICE');
    `);

    await duckDb.execute(
      `INSERT INTO _price_seed (symbol, close, date, currency) VALUES ('BTC', 60000, DATE '2024-06-01', 'EUR')`,
    );
    await duckDb.rebuildDerivedChain();

    const [btc] = await adapter.getHoldingsSnapshot('acc-1', 'EUR');
    expect(Number(btc.totalQty)).toBe(2);
    expect(Number(btc.trustedQty)).toBe(1);
    expect(Number(btc.currentValueFiat)).toBe(120000);
    expect(Number(btc.trustedValueFiat)).toBe(60000);
    expect(Number(btc.totalCostFiat)).toBe(50000);
    expect(Number(btc.avgUnitCost)).toBe(50000);
    expect(Number(btc.unrealizedPnlFiat)).toBe(10000);
    expect(btc.basisTrust).toEqual({
      kind: 'PARTIAL',
      excludedLotCount: 1,
      flags: ['MISSING_PRICE'],
    });
  });

  it('withholds basis, avgUnitCost, and unrealizedPnlFiat as null (never 0) for UNTRUSTED holdings while preserving market value', async () => {
    sqliteDb.exec(`
      INSERT INTO assets (id, symbol) VALUES ('SOL', 'SOL');
      INSERT INTO accounts (id, name, type) VALUES ('acc-1', 'Binance', 'exchange');

      INSERT INTO spot_transactions
        (id, id_hash, account_id, tx_type, asset_in_id, amount_in, total_fiat, price_fiat, fiat_currency, timestamp, status)
      VALUES
        ('tx-sol-1', 'h-sol-1', 'acc-1', 'DEPOSIT', 'SOL', '60.0', '0', '0', 'EUR', '2024-01-01T10:00:00Z', 'COMPLETED'),
        ('tx-sol-2', 'h-sol-2', 'acc-1', 'DEPOSIT', 'SOL', '40.0', '0', '0', 'EUR', '2024-01-02T10:00:00Z', 'COMPLETED');

      INSERT INTO tax_lots
        (id, spot_transaction_id, asset_id, account_id, original_qty, remaining_qty,
         unit_cost_fiat, total_cost_fiat, fiat_currency, acquisition_timestamp, exchange_location,
         status, quality_flag)
      VALUES
        ('lot-sol-1', 'tx-sol-1', 'SOL', 'acc-1', '60.0', '60.0', '0.00', '0.00', 'EUR',
         '2024-01-01T10:00:00Z', 'Binance', 'OPEN', 'CURRENCY_MISMATCH'),
        ('lot-sol-2', 'tx-sol-2', 'SOL', 'acc-1', '40.0', '40.0', '0.00', '0.00', 'EUR',
         '2024-01-02T10:00:00Z', 'Binance', 'OPEN', 'CURRENCY_MISMATCH');
    `);

    await duckDb.execute(
      `INSERT INTO _price_seed (symbol, close, date, currency) VALUES ('SOL', 150, DATE '2024-06-01', 'EUR')`,
    );
    await duckDb.rebuildDerivedChain();

    const [sol] = await adapter.getHoldingsSnapshot('acc-1', 'EUR');
    expect(Number(sol.totalQty)).toBe(100);
    expect(Number(sol.trustedQty)).toBe(0);
    expect(Number(sol.currentValueFiat)).toBe(15000);
    expect(sol.trustedValueFiat).toBeNull();
    expect(sol.totalCostFiat).toBeNull();
    expect(sol.avgUnitCost).toBeNull();
    expect(sol.costBasis).toBeNull();
    expect(sol.unrealizedPnlFiat).toBeNull();
    expect(sol.basisTrust).toEqual({
      kind: 'UNTRUSTED',
      excludedLotCount: 2,
      flags: ['CURRENCY_MISMATCH'],
    });
  });

  it('counts an external open deposit lot in ledger.tax_lots exactly once after derived-chain rebuild', async () => {
    sqliteDb.exec(`
      INSERT INTO assets (id, symbol) VALUES ('ADA', 'ADA');
      INSERT INTO accounts (id, name, type) VALUES ('acc-1', 'Kraken', 'exchange');

      INSERT INTO spot_transactions
        (id, id_hash, account_id, tx_type, asset_in_id, amount_in, total_fiat, price_fiat, fiat_currency, timestamp, status)
      VALUES
        ('tx-dep', 'h-dep', 'acc-1', 'DEPOSIT', 'ADA', '500.0', '250.00', '0.50', 'EUR', '2024-01-01T10:00:00Z', 'COMPLETED');

      INSERT INTO tax_lots
        (id, spot_transaction_id, asset_id, account_id, original_qty, remaining_qty,
         unit_cost_fiat, total_cost_fiat, fiat_currency, acquisition_timestamp, exchange_location,
         status, quality_flag)
      VALUES
        ('lot-dep', 'tx-dep', 'ADA', 'acc-1', '500.0', '500.0', '0.50', '250.00', 'EUR',
         '2024-01-01T10:00:00Z', 'Kraken', 'OPEN', NULL);
    `);

    await duckDb.rebuildDerivedChain();

    const [ada] = await adapter.getHoldingsSnapshot('acc-1', 'EUR');
    expect(Number(ada.totalQty)).toBe(500);
    expect(Number(ada.trustedQty)).toBe(500);
    expect(Number(ada.totalCostFiat)).toBe(250);
    expect(ada.basisTrust).toEqual({ kind: 'TRUSTED' });
  });

  it('[Strict TDD] should aggregate derivatives realized PnL, funding, and fees by contract', async () => {
    // Seed assets and accounts
    sqliteDb
      .prepare("INSERT INTO assets (id, symbol) VALUES ('BTC', 'BTC')")
      .run();
    sqliteDb
      .prepare("INSERT INTO assets (id, symbol) VALUES ('EUR', 'EUR')")
      .run();
    sqliteDb
      .prepare(
        "INSERT INTO accounts (id, name, type) VALUES ('acc-1', 'Binance', 'exchange')",
      )
      .run();

    // Seed futures transactions
    // 1. Profit trade
    sqliteDb
      .prepare(
        `
      INSERT INTO futures_transactions (id, id_hash, account_id, tx_type, symbol, realized_pnl, funding_amount, fee_amount, fee_asset_id, settlement_asset_id, fiat_currency, timestamp, status)
      VALUES ('f-1', 'hf1', 'acc-1', 'TRADE', 'BTCUSDT', '600.00', '20.00', '5.00', 'EUR', 'EUR', 'EUR', '2023-01-02T10:00:00Z', 'COMPLETED')
    `,
      )
      .run();

    // 2. Loss trade
    sqliteDb
      .prepare(
        `
      INSERT INTO futures_transactions (id, id_hash, account_id, tx_type, symbol, realized_pnl, funding_amount, fee_amount, fee_asset_id, settlement_asset_id, fiat_currency, timestamp, status)
      VALUES ('f-2', 'hf2', 'acc-1', 'TRADE', 'BTCUSDT', '-100.00', '-5.00', '5.00', 'EUR', 'EUR', 'EUR', '2023-01-03T10:00:00Z', 'COMPLETED')
    `,
      )
      .run();

    const derivPnls = await adapter.getDerivativesPnl('acc-1', 'EUR');

    expect(derivPnls).toHaveLength(1);
    const btc = derivPnls[0];
    expect(btc.symbol).toBe('BTCUSDT');
    expect(Number(btc.realizedPnl)).toBe(500); // 600 - 100
    expect(Number(btc.funding)).toBe(15); // 20 - 5
    expect(Number(btc.fees)).toBe(10); // 5 + 5
    expect(Number(btc.netPnl)).toBe(505); // 500 + 15 - 10
    expect(btc.currency).toBe('EUR');
  });

  // ---------------------------------------------------------------------------
  // SQL Injection Prevention Tests (tasks 0.1, 7.8)
  // ---------------------------------------------------------------------------

  it('[SQL Injection] getHoldingsSnapshot with malicious accountId returns empty results safely', async () => {
    const maliciousId = "'; DROP TABLE tax_lots; --";
    // Should NOT throw and should NOT expose any data
    const result = await adapter.getHoldingsSnapshot(maliciousId);
    expect(result).toEqual([]);
  });

  it('[SQL Injection] getDerivativesPnl with malicious accountId returns empty results safely', async () => {
    // Seed a real account with data to confirm filtering works
    sqliteDb
      .prepare("INSERT INTO assets (id, symbol) VALUES ('ETH', 'ETH')")
      .run();
    sqliteDb
      .prepare("INSERT INTO accounts (id, name, type) VALUES ('real-acc', 'Kraken', 'exchange')")
      .run();
    sqliteDb
      .prepare(`
        INSERT INTO futures_transactions (id, id_hash, account_id, tx_type, symbol, realized_pnl, timestamp, status)
        VALUES ('f-safe', 'hfsafe', 'real-acc', 'TRADE', 'ETHUSDT', '100.00', '2023-01-01T10:00:00Z', 'COMPLETED')
      `)
      .run();

    const maliciousId = "real-acc' OR '1'='1";
    const result = await adapter.getDerivativesPnl(maliciousId);
    // Parameterized queries must return 0 results for non-matching accountId
    expect(result).toEqual([]);
  });
});
