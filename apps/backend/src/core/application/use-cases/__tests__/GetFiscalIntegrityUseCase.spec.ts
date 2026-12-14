import { describe, it, expect, vi } from 'vitest';
import { GetFiscalIntegrityUseCase } from '../GetFiscalIntegrityUseCase.js';
import type {
  FifoDataQualityRow,
  ITaxCalculatorPort,
} from '../../../domain/ports/ITaxCalculatorPort.js';
import type { IUserSettingsPort } from '../../../domain/ports/IUserSettingsPort.js';
import type {
  IPriceBackfillStatusPort,
  PriceBackfillAttemptRecord,
} from '../../../domain/ports/IPriceBackfillStatusPort.js';
import type { FifoChainFreshnessService } from '../../services/FifoChainFreshnessService.js';

const fakeFreshnessService = {
  ensureFresh: vi.fn().mockResolvedValue({
    kind: 'fresh',
    buildId: 'test-build',
    builtAt: '2026-01-01T00:00:00Z',
  }),
} as unknown as FifoChainFreshnessService;

function row(overrides: Partial<FifoDataQualityRow>): FifoDataQualityRow {
  return {
    quality_flag: 'MISSING_PRICE',
    severity: 'medium',
    asset_id: 'XRP',
    account_id: 'acc-1',
    tx_id: 'tx-1',
    occurred_at: '2024-01-01T00:00:00.000Z',
    detail_key: 'fifo_quality.missing_price',
    pending_review: true,
    ...overrides,
  };
}

function makeUseCase(
  rows: FifoDataQualityRow[],
  needsRecalculation: string | null = null,
  backfillRecords?: PriceBackfillAttemptRecord[],
) {
  const taxCalculatorPort: ITaxCalculatorPort = {
    getSpanishTaxReport: vi.fn(),
    calculateLotsAndEvents: vi.fn().mockResolvedValue({ lots: [], events: [] }),
    calculateCustodyEntries: vi.fn().mockResolvedValue([]),
    getLotCustodyLocations: vi.fn().mockResolvedValue([]),
    getLotCustodyTimeline: vi.fn().mockResolvedValue([]),
    getDataQuality: vi.fn().mockResolvedValue(rows),
    getConvertedDisposalEvents: vi.fn().mockResolvedValue([]),
  };
  const userSettingsPort: IUserSettingsPort = {
    getSetting: vi.fn().mockResolvedValue(needsRecalculation),
    setSetting: vi.fn(),
  };
  const priceBackfillStatusPort: IPriceBackfillStatusPort | undefined =
    backfillRecords === undefined
      ? undefined
      : {
          recordFailure: vi.fn(),
          recordResolved: vi.fn(),
          getAll: vi.fn().mockResolvedValue(backfillRecords),
        };
  return {
    useCase: new GetFiscalIntegrityUseCase(
      taxCalculatorPort,
      userSettingsPort,
      fakeFreshnessService,
      priceBackfillStatusPort,
    ),
    taxCalculatorPort,
    userSettingsPort,
    priceBackfillStatusPort,
  };
}

describe('GetFiscalIntegrityUseCase', () => {
  it('groups defects by flag with a count per group', async () => {
    const { useCase } = makeUseCase([
      row({ tx_id: 'tx-1' }),
      row({ tx_id: 'tx-2' }),
      row({ quality_flag: 'CUSTODY_RESIDUAL', severity: 'low', tx_id: null, pending_review: false }),
    ]);

    const report = await useCase.execute({});

    expect(report.groups.map((g) => [g.quality_flag, g.count])).toEqual([
      ['MISSING_PRICE', 2],
      ['CUSTODY_RESIDUAL', 1],
    ]);
    expect(report.totalDefects).toBe(3);
  });

  it('orders groups by severity, highest first', async () => {
    const { useCase } = makeUseCase([
      row({ quality_flag: 'CUSTODY_RESIDUAL', severity: 'low' }),
      row({ quality_flag: 'MISSING_PRICE', severity: 'medium' }),
      row({ quality_flag: 'UNTRACKED_INFLOW', severity: 'high' }),
    ]);

    const report = await useCase.execute({});

    expect(report.groups.map((g) => g.severity)).toEqual(['high', 'medium', 'low']);
  });

  it('reports the canonical severity even when the row disagrees', async () => {
    // One ranking in the system. A row arriving with a stale severity is reported at the severity
    // the shared vocabulary assigns, so the engine and the UI cannot disagree about urgency.
    const { useCase } = makeUseCase([row({ quality_flag: 'UNTRACKED_INFLOW', severity: 'low' })]);

    const report = await useCase.execute({});

    expect(report.groups[0].severity).toBe('high');
  });

  it('counts the rows a user can act on, per group and overall', async () => {
    const { useCase } = makeUseCase([
      row({ tx_id: 'tx-1', pending_review: true }),
      row({ tx_id: 'tx-2', pending_review: false }),
      row({ quality_flag: 'UNTRACKED_INFLOW', tx_id: 'tx-3', pending_review: true }),
    ]);

    const report = await useCase.execute({});

    const byFlag = new Map(report.groups.map((g) => [g.quality_flag, g]));
    expect(byFlag.get('MISSING_PRICE')?.pendingReview).toBe(1);
    expect(byFlag.get('UNTRACKED_INFLOW')?.pendingReview).toBe(1);
    expect(report.pendingReview).toBe(2);
  });

  it('carries each row through with the identity needed to assign a value', async () => {
    const { useCase } = makeUseCase([row({ tx_id: 'tx-42' })]);

    const report = await useCase.execute({});

    expect(report.groups[0].rows).toEqual([
      {
        quality_flag: 'MISSING_PRICE',
        severity: 'medium',
        asset_id: 'XRP',
        account_id: 'acc-1',
        tx_id: 'tx-42',
        occurred_at: '2024-01-01T00:00:00.000Z',
        detail_key: 'fifo_quality.missing_price',
        pending_review: true,
        backfill_status: { kind: 'pending' },
      },
    ]);
  });

  it('returns a healthy report for a clean ledger', async () => {
    const { useCase } = makeUseCase([]);

    const report = await useCase.execute({});

    expect(report.groups).toEqual([]);
    expect(report.totalDefects).toBe(0);
    expect(report.pendingReview).toBe(0);
    expect(report.needsRecalculation).toBe(false);
  });

  it('reports that derived figures are pending recalculation', async () => {
    const { useCase } = makeUseCase([], 'true');

    const report = await useCase.execute({});

    expect(report.needsRecalculation).toBe(true);
  });

  it('scopes the query to the requested account', async () => {
    const { useCase, taxCalculatorPort } = makeUseCase([]);

    await useCase.execute({ accountId: 'acc-9' });

    expect(taxCalculatorPort.getDataQuality).toHaveBeenCalledWith('acc-9');
  });

  it('never writes a setting while reporting', async () => {
    const { useCase, userSettingsPort } = makeUseCase([row({})], 'true');

    await useCase.execute({});

    expect(userSettingsPort.setSetting).not.toHaveBeenCalled();
  });

  describe('MISSING_PRICE backfill_status enrichment & read isolation', () => {
    it('enriches MISSING_PRICE rows without a persisted attempt as pending', async () => {
      const { useCase } = makeUseCase([row({ asset_id: 'HBAR', tx_id: 'tx-hbar' })], null, []);

      const report = await useCase.execute({});

      expect(report.groups[0]?.rows[0]?.backfill_status).toEqual({ kind: 'pending' });
    });

    it('enriches MISSING_PRICE rows matching a failed attempt by exact asset_id', async () => {
      const { useCase } = makeUseCase(
        [row({ asset_id: 'asset-uuid-hbar', tx_id: 'tx-hbar' })],
        null,
        [
          {
            assetId: 'asset-uuid-hbar',
            symbol: 'HBAR',
            rangeFrom: '2020-01-01',
            rangeTo: '2025-02-01',
            outcome: 'failed',
            attempts: 3,
            lastAttemptAt: '2025-02-01T10:00:00.000Z',
            lastErrorClass: 'PAIR_UNSUPPORTED',
            updatedAt: '2025-02-01T10:00:00.000Z',
          },
        ],
      );

      const report = await useCase.execute({});

      expect(report.groups[0]?.rows[0]?.backfill_status).toEqual({
        kind: 'failed',
        attempts: 3,
        lastAttemptAt: '2025-02-01T10:00:00.000Z',
        lastErrorClass: 'PAIR_UNSUPPORTED',
      });
    });

    it('falls back to case-insensitive uppercase symbol match when row.asset_id carries the ticker', async () => {
      const { useCase } = makeUseCase(
        [row({ asset_id: 'hbar', tx_id: 'tx-hbar' })],
        null,
        [
          {
            assetId: 'asset-uuid-hbar',
            symbol: 'HBAR',
            rangeFrom: '2020-01-01',
            rangeTo: '2025-02-01',
            outcome: 'failed',
            attempts: 2,
            lastAttemptAt: '2025-02-02T12:00:00.000Z',
            lastErrorClass: 'EMPTY_SERIES',
            updatedAt: '2025-02-02T12:00:00.000Z',
          },
        ],
      );

      const report = await useCase.execute({});

      expect(report.groups[0]?.rows[0]?.backfill_status).toEqual({
        kind: 'failed',
        attempts: 2,
        lastAttemptAt: '2025-02-02T12:00:00.000Z',
        lastErrorClass: 'EMPTY_SERIES',
      });
    });

    it('enriches MISSING_PRICE rows matching a resolved attempt prior to recalculation', async () => {
      const { useCase } = makeUseCase(
        [row({ asset_id: 'BTC', tx_id: 'tx-btc' })],
        'true',
        [
          {
            assetId: 'asset-uuid-btc',
            symbol: 'BTC',
            rangeFrom: '2024-01-01',
            rangeTo: '2025-02-03',
            outcome: 'resolved',
            attempts: 0,
            lastAttemptAt: '2025-02-03T08:30:00.000Z',
            lastErrorClass: null,
            updatedAt: '2025-02-03T08:30:00.000Z',
          },
        ],
      );

      const report = await useCase.execute({});

      expect(report.groups[0]?.rows[0]?.backfill_status).toEqual({
        kind: 'resolved',
        lastAttemptAt: '2025-02-03T08:30:00.000Z',
      });
    });

    it('strictly omits backfill_status on non-MISSING_PRICE quality flags even if asset has an attempt record', async () => {
      const { useCase } = makeUseCase(
        [
          row({
            quality_flag: 'MISSING_FX_RATE',
            asset_id: 'HBAR',
            detail_key: 'fifo_quality.missing_fx_rate',
          }),
          row({
            quality_flag: 'CUSTODY_RESIDUAL',
            severity: 'low',
            asset_id: 'HBAR',
            tx_id: null,
            pending_review: false,
            detail_key: 'fifo_quality.custody_residual',
          }),
        ],
        null,
        [
          {
            assetId: 'HBAR',
            symbol: 'HBAR',
            rangeFrom: '2020-01-01',
            rangeTo: '2025-02-01',
            outcome: 'failed',
            attempts: 4,
            lastAttemptAt: '2025-02-01T10:00:00.000Z',
            lastErrorClass: 'PAIR_UNSUPPORTED',
            updatedAt: '2025-02-01T10:00:00.000Z',
          },
        ],
      );

      const report = await useCase.execute({});

      for (const group of report.groups) {
        for (const r of group.rows) {
          expect('backfill_status' in r).toBe(false);
        }
      }
    });

    it('[Threat Matrix — Read isolation] triggers zero network calls and zero backfill/FIFO mutations on read', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const { useCase, taxCalculatorPort, userSettingsPort, priceBackfillStatusPort } = makeUseCase(
        [row({ asset_id: 'HBAR' })],
        null,
        [],
      );

      await useCase.execute({});

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(priceBackfillStatusPort?.getAll).toHaveBeenCalledOnce();
      expect(priceBackfillStatusPort?.recordFailure).not.toHaveBeenCalled();
      expect(priceBackfillStatusPort?.recordResolved).not.toHaveBeenCalled();
      expect(userSettingsPort.setSetting).not.toHaveBeenCalled();
      expect(taxCalculatorPort.calculateLotsAndEvents).not.toHaveBeenCalled();
      expect(taxCalculatorPort.calculateCustodyEntries).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });
  });
});
