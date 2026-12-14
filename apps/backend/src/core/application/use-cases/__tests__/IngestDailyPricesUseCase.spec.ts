import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Mocked } from 'vitest';
import {
  IngestDailyPricesUseCase,
  classifyPriceBackfillError,
  computeIngestionJobs,
  addDays,
  todayUTC,
  type IngestionJob,
} from '../IngestDailyPricesUseCase.js';
import type { ILedgerPort } from '../../../domain/ports/ILedgerPort.js';
import type { IPriceIngestionPort } from '../../../domain/ports/IPriceIngestionPort.js';
import type { IHistoricalMarketDataPort } from '../../../domain/ports/IHistoricalMarketDataPort.js';
import type { IPriceBackfillStatusPort } from '../../../domain/ports/IPriceBackfillStatusPort.js';
import type { IUserSettingsPort } from '../../../domain/ports/IUserSettingsPort.js';

// ---------------------------------------------------------------------------
// Pure helpers — no mocks needed
// ---------------------------------------------------------------------------

describe('addDays()', () => {
  it('adds days within the same month', () => {
    expect(addDays('2024-01-10', 5)).toBe('2024-01-15');
  });

  it('[Strict TDD] handles cross-month boundary (Jan 31 + 1 = Feb 1)', () => {
    expect(addDays('2024-01-31', 1)).toBe('2024-02-01');
  });

  it('[Strict TDD] handles cross-year boundary (Dec 31 + 1 = Jan 1)', () => {
    expect(addDays('2023-12-31', 1)).toBe('2024-01-01');
  });

  it('handles leap day (Feb 28 + 1 = Feb 29 in leap year)', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });
});

describe('todayUTC()', () => {
  it('[Strict TDD] returns a valid ISO-8601 date string (YYYY-MM-DD)', () => {
    const result = todayUTC();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns a date that is today or earlier (not in the future)', () => {
    const result = todayUTC();
    const now = new Date().toISOString().slice(0, 10);
    expect(result <= now).toBe(true);
  });
});

describe('computeIngestionJobs()', () => {
  const today = '2024-06-15';

  it('[Strict TDD] returns empty array when no assets are tracked', () => {
    const jobs = computeIngestionJobs([], new Map(), today);
    expect(jobs).toEqual([]);
  });

  it('[Strict TDD] returns empty array when all assets are up-to-date', () => {
    const assets = [{ assetId: 'uuid-btc', symbol: 'BTC' }];
    const lastDates = new Map<string, string | null>([['BTC', today]]);
    const jobs = computeIngestionJobs(assets, lastDates, today);
    expect(jobs).toEqual([]);
  });

  it('[Strict TDD] uses "2020-01-01" as fromDate when lastDate is null (first run)', () => {
    const assets = [{ assetId: 'uuid-btc', symbol: 'BTC' }];
    const lastDates = new Map<string, string | null>([['BTC', null]]);
    const jobs = computeIngestionJobs(assets, lastDates, today);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject<IngestionJob>({
      assetId: 'uuid-btc',
      symbol: 'BTC',
      fromDate: '2020-01-01',
      toDate: today,
    });
  });

  it('[Strict TDD] computes correct fromDate = lastDate + 1 day', () => {
    const assets = [{ assetId: 'uuid-eth', symbol: 'ETH' }];
    const lastDates = new Map<string, string | null>([['ETH', '2024-06-10']]);
    const jobs = computeIngestionJobs(assets, lastDates, today);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.fromDate).toBe('2024-06-11');
    expect(jobs[0]?.toDate).toBe(today);
  });

  it('handles multiple assets with mixed states', () => {
    const assets = [
      { assetId: 'uuid-btc', symbol: 'BTC' },
      { assetId: 'uuid-eth', symbol: 'ETH' },
      { assetId: 'uuid-sol', symbol: 'SOL' },
    ];
    const lastDates = new Map<string, string | null>([
      ['BTC', today], // up-to-date → skip
      ['ETH', '2024-05-01'], // stale → include
      ['SOL', null], // never ingested → include with default start
    ]);
    const jobs = computeIngestionJobs(assets, lastDates, today);
    expect(jobs).toHaveLength(2);
    expect(jobs.map((j) => j.symbol).sort()).toEqual(['ETH', 'SOL']);
  });
});

// ---------------------------------------------------------------------------
// IngestDailyPricesUseCase.execute() — integration test with mocks
// ---------------------------------------------------------------------------

function makeMockLedger(): Mocked<ILedgerPort> {
  return {
    initialize: vi.fn(),
    getSpotTransactions: vi.fn(),
    saveSpotTransaction: vi.fn(),
    getFuturesTransactions: vi.fn(),
    saveFuturesTransaction: vi.fn(),
    getCollateralMovements: vi.fn(),
    saveCollateralMovement: vi.fn(),
    getTaxLots: vi.fn(),
    createTaxLot: vi.fn(),
    getLotHistoryEvents: vi.fn(),
    saveLotHistoryEvent: vi.fn(),
    runInTransaction: vi.fn(async (work: () => Promise<unknown>) => work()),
    reconcileTaxLots: vi.fn(),
    reconcileLotHistoryEvents: vi.fn(),
    reconcileCustodyEntries: vi.fn(),
    getCustodyEntries: vi.fn(),
    getSpotTransactionOverride: vi.fn(),
    getSpotTransactionOverrides: vi.fn().mockResolvedValue([]),
    setSpotTransactionOverride: vi.fn(),
    removeSpotTransactionOverride: vi.fn(),
    getTransferDestinationOverrides: vi.fn(),
    setTransferDestinationOverride: vi.fn(),
    removeTransferDestinationOverride: vi.fn(),
    getAccounts: vi.fn(),
    ensureAssetExists: vi.fn(),
    ensureAccountExists: vi.fn(),
    getTrackedAssets: vi.fn(),
  } as Mocked<ILedgerPort>;
}

function makeMockPriceIngestion(): Mocked<IPriceIngestionPort> {
  return {
    getLastIngestedDate: vi.fn(),
    writePricesToParquet: vi.fn(),
  } as Mocked<IPriceIngestionPort>;
}

function makeMockHistoricalData(): Mocked<IHistoricalMarketDataPort> {
  return {
    getHistoricalOHLCV: vi.fn(),
  } as Mocked<IHistoricalMarketDataPort>;
}

describe('[Strict TDD] IngestDailyPricesUseCase.execute()', () => {
  let ledger: Mocked<ILedgerPort>;
  let priceIngestion: Mocked<IPriceIngestionPort>;
  let historicalData: Mocked<IHistoricalMarketDataPort>;
  let useCase: IngestDailyPricesUseCase;

  beforeEach(() => {
    ledger = makeMockLedger();
    priceIngestion = makeMockPriceIngestion();
    historicalData = makeMockHistoricalData();
    useCase = new IngestDailyPricesUseCase(ledger, priceIngestion, historicalData);
  });

  it('returns empty results when no assets are tracked', async () => {
    ledger.getTrackedAssets.mockResolvedValue([]);
    const results = await useCase.execute();
    expect(results).toEqual([]);
    expect(priceIngestion.getLastIngestedDate).not.toHaveBeenCalled();
    expect(historicalData.getHistoricalOHLCV).not.toHaveBeenCalled();
  });

  it('[Strict TDD] full Functional Sandwich: tracked assets → dates → fetch → write', async () => {
    const today = todayUTC();
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-btc', symbol: 'BTC' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue(null); // never ingested

    const mockRecord = {
      date: '2024-01-01',
      assetId: '',
      symbol: 'BTC',
      open: 42000,
      high: 43000,
      low: 41000,
      close: 42500,
      volume: 1000,
      currency: 'USD',
    };
    historicalData.getHistoricalOHLCV.mockResolvedValue([mockRecord]);
    priceIngestion.writePricesToParquet.mockResolvedValue(undefined);

    const results = await useCase.execute();

    // Step 1: getTrackedAssets was called
    expect(ledger.getTrackedAssets).toHaveBeenCalledOnce();

    // Step 2: getLastIngestedDate was called per asset
    expect(priceIngestion.getLastIngestedDate).toHaveBeenCalledWith('BTC');

    // Step 3 + 4: getHistoricalOHLCV was called with correct fromDate
    expect(historicalData.getHistoricalOHLCV).toHaveBeenCalledWith('BTC', '2020-01-01');

    // Step 5: writePricesToParquet was called with hydrated records (assetId injected)
    expect(priceIngestion.writePricesToParquet).toHaveBeenCalledWith([
      { ...mockRecord, assetId: 'uuid-btc' },
    ]);

    // Result shape
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ asset: 'BTC', datesFetched: 1, errors: [] });
  });

  it('[Strict TDD] skips an asset if already up-to-date', async () => {
    const today = todayUTC();
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-btc', symbol: 'BTC' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue(today); // already current

    const results = await useCase.execute();

    expect(historicalData.getHistoricalOHLCV).not.toHaveBeenCalled();
    expect(priceIngestion.writePricesToParquet).not.toHaveBeenCalled();
    expect(results).toEqual([]);
  });

  it('[Strict TDD] records errors for failed assets without stopping other assets', async () => {
    ledger.getTrackedAssets.mockResolvedValue([
      { assetId: 'uuid-btc', symbol: 'BTC' },
      { assetId: 'uuid-eth', symbol: 'ETH' },
    ]);
    priceIngestion.getLastIngestedDate.mockResolvedValue(null);
    historicalData.getHistoricalOHLCV
      .mockRejectedValueOnce(new Error('API error for BTC'))
      .mockResolvedValueOnce([]);

    const results = await useCase.execute();

    expect(results).toHaveLength(2);
    const btcResult = results.find((r) => r.asset === 'BTC');
    const ethResult = results.find((r) => r.asset === 'ETH');
    expect(btcResult?.errors).toHaveLength(1);
    expect(btcResult?.errors[0]).toContain('API error for BTC');
    expect(ethResult?.errors).toHaveLength(0);
  });
});

function makeMockBackfillStatusPort(): Mocked<IPriceBackfillStatusPort> {
  return {
    recordFailure: vi.fn().mockResolvedValue(undefined),
    recordResolved: vi.fn().mockResolvedValue(undefined),
    getAll: vi.fn().mockResolvedValue([]),
  };
}

function makeMockUserSettingsPort(): Mocked<IUserSettingsPort> {
  return {
    getSetting: vi.fn().mockResolvedValue(null),
    setSetting: vi.fn().mockResolvedValue(undefined),
  };
}

describe('[Strict TDD] classifyPriceBackfillError()', () => {
  it.each([
    ['HTTP 429 retry exhaustion', new Error('[KrakenAdapter] Rate limited (429) on attempt 5'), 'RATE_LIMITED'],
    ['Too Many Requests message', new Error('Too Many Requests'), 'RATE_LIMITED'],
    ['Kraken unknown asset pair', new Error('[KrakenAdapter] Kraken API error for HBARUSD: EQuery:Unknown asset pair'), 'PAIR_UNSUPPORTED'],
    ['Unsupported asset symbol', new Error('Unsupported asset symbol: PEPE2'), 'PAIR_UNSUPPORTED'],
    ['Node fetch failure', new TypeError('fetch failed'), 'NETWORK_ERROR'],
    ['ECONNREFUSED socket error', new Error('connect ECONNREFUSED 127.0.0.1:443'), 'NETWORK_ERROR'],
    ['Request timeout', new Error('Request timed out after 10000ms'), 'NETWORK_ERROR'],
    ['Unexpected storage/API error', new Error('Parquet write failed: disk full'), 'UNKNOWN_ERROR'],
  ] as const)('classifies %s as %s', (_label, error, expected) => {
    expect(classifyPriceBackfillError(error)).toBe(expected);
  });
});

describe('[Strict TDD] IngestDailyPricesUseCase — backfill observability & freshness', () => {
  let ledger: Mocked<ILedgerPort>;
  let priceIngestion: Mocked<IPriceIngestionPort>;
  let historicalData: Mocked<IHistoricalMarketDataPort>;
  let backfillStatus: Mocked<IPriceBackfillStatusPort>;
  let userSettings: Mocked<IUserSettingsPort>;
  let useCase: IngestDailyPricesUseCase;

  beforeEach(() => {
    ledger = makeMockLedger();
    priceIngestion = makeMockPriceIngestion();
    historicalData = makeMockHistoricalData();
    backfillStatus = makeMockBackfillStatusPort();
    userSettings = makeMockUserSettingsPort();
    useCase = new IngestDailyPricesUseCase(
      ledger,
      priceIngestion,
      historicalData,
      backfillStatus,
      userSettings,
    );
  });

  it.each([
    ['RATE_LIMITED', new Error('[KrakenAdapter] Rate limited (429) on attempt 5')],
    ['PAIR_UNSUPPORTED', new Error('[KrakenAdapter] Kraken API error for HBARUSD: EQuery:Unknown asset pair')],
    ['NETWORK_ERROR', new TypeError('fetch failed')],
    ['UNKNOWN_ERROR', new Error('Unexpected provider payload error')],
  ] as const)('records %s failure when provider fetch fails', async (expectedClass, thrownError) => {
    const today = todayUTC();
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-hbar', symbol: 'HBAR' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue(null);
    historicalData.getHistoricalOHLCV.mockRejectedValueOnce(thrownError);

    const results = await useCase.execute();

    expect(results[0]?.errors).toHaveLength(1);
    expect(backfillStatus.recordFailure).toHaveBeenCalledWith({
      assetId: 'uuid-hbar',
      symbol: 'HBAR',
      rangeFrom: '2020-01-01',
      rangeTo: today,
      errorClass: expectedClass,
    });
    expect(backfillStatus.recordResolved).not.toHaveBeenCalled();
    expect(userSettings.setSetting).not.toHaveBeenCalled();
  });

  it('records UNKNOWN_ERROR failure and skips needs_recalculation when Parquet persistence throws', async () => {
    const today = todayUTC();
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-btc', symbol: 'BTC' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue('2024-01-01');
    historicalData.getHistoricalOHLCV.mockResolvedValueOnce([
      {
        date: '2024-01-02',
        assetId: '',
        symbol: 'BTC',
        open: 42000,
        high: 43000,
        low: 41000,
        close: 42500,
        volume: 100,
        currency: 'USD',
      },
    ]);
    priceIngestion.writePricesToParquet.mockRejectedValueOnce(new Error('DuckDB lock conflict'));

    await useCase.execute();

    expect(backfillStatus.recordFailure).toHaveBeenCalledWith({
      assetId: 'uuid-btc',
      symbol: 'BTC',
      rangeFrom: '2024-01-02',
      rangeTo: today,
      errorClass: 'UNKNOWN_ERROR',
    });
    expect(backfillStatus.recordResolved).not.toHaveBeenCalled();
    expect(userSettings.setSetting).not.toHaveBeenCalled();
  });

  it('does NOT record a failure when provider returns 0 candles and fromDate === todayUTC (already up to date)', async () => {
    const today = todayUTC();
    const yesterday = addDays(today, -1);
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-btc', symbol: 'BTC' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue(yesterday); // fromDate === today
    historicalData.getHistoricalOHLCV.mockResolvedValueOnce([]);

    const results = await useCase.execute();

    expect(results).toEqual([{ asset: 'BTC', datesFetched: 0, errors: [] }]);
    expect(backfillStatus.recordFailure).not.toHaveBeenCalled();
    expect(backfillStatus.recordResolved).not.toHaveBeenCalled();
    expect(userSettings.setSetting).not.toHaveBeenCalled();
  });

  it('records EMPTY_SERIES failure when provider returns 0 candles for a historical gap (fromDate < todayUTC)', async () => {
    const today = todayUTC();
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-hbar', symbol: 'HBAR' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue('2024-01-10'); // fromDate = 2024-01-11 < today
    historicalData.getHistoricalOHLCV.mockResolvedValueOnce([]);

    const results = await useCase.execute();

    expect(results).toEqual([{ asset: 'HBAR', datesFetched: 0, errors: [] }]);
    expect(backfillStatus.recordFailure).toHaveBeenCalledWith({
      assetId: 'uuid-hbar',
      symbol: 'HBAR',
      rangeFrom: '2024-01-11',
      rangeTo: today,
      errorClass: 'EMPTY_SERIES',
    });
    expect(backfillStatus.recordResolved).not.toHaveBeenCalled();
    expect(userSettings.setSetting).not.toHaveBeenCalled();
  });

  it('records resolved and sets needs_recalculation = "true" when new candles (> 0) are written to Parquet', async () => {
    const today = todayUTC();
    ledger.getTrackedAssets.mockResolvedValue([{ assetId: 'uuid-btc', symbol: 'BTC' }]);
    priceIngestion.getLastIngestedDate.mockResolvedValue('2024-01-10');
    historicalData.getHistoricalOHLCV.mockResolvedValueOnce([
      {
        date: '2024-01-11',
        assetId: '',
        symbol: 'BTC',
        open: 45000,
        high: 46000,
        low: 44000,
        close: 45500,
        volume: 500,
        currency: 'USD',
      },
    ]);
    priceIngestion.writePricesToParquet.mockResolvedValueOnce(undefined);

    const results = await useCase.execute();

    expect(results).toEqual([{ asset: 'BTC', datesFetched: 1, errors: [] }]);
    expect(backfillStatus.recordResolved).toHaveBeenCalledWith({
      assetId: 'uuid-btc',
      symbol: 'BTC',
      rangeFrom: '2024-01-11',
      rangeTo: today,
    });
    expect(userSettings.setSetting).toHaveBeenCalledWith('needs_recalculation', 'true');
    expect(backfillStatus.recordFailure).not.toHaveBeenCalled();
  });
});
