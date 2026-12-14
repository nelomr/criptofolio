import {
  FIFO_QUALITY_FLAGS,
  FLAG_SEVERITIES,
  FLAG_SEVERITY,
  type FifoQualityFlag,
  type FlagSeverity,
  type PriceBackfillStatus,
} from '@criptofolio/shared-types';
import type {
  FifoDataQualityRow,
  ITaxCalculatorPort,
} from '../../domain/ports/ITaxCalculatorPort.js';
import type {
  IPriceBackfillStatusPort,
  PriceBackfillAttemptRecord,
} from '../../domain/ports/IPriceBackfillStatusPort.js';
import type { IUserSettingsPort } from '../../domain/ports/IUserSettingsPort.js';
import type { FifoChainFreshnessService } from '../services/FifoChainFreshnessService.js';

export interface GetFiscalIntegrityRequest {
  accountId?: string;
}

export type FiscalIntegrityRow = FifoDataQualityRow & {
  backfill_status?: PriceBackfillStatus;
};

export interface FiscalIntegrityGroup {
  quality_flag: FifoQualityFlag;
  severity: FlagSeverity;
  count: number;
  /** Rows the user can resolve by declaring a value or a destination. */
  pendingReview: number;
  rows: FiscalIntegrityRow[];
}

export interface FiscalIntegrityReport {
  groups: FiscalIntegrityGroup[];
  totalDefects: number;
  pendingReview: number;
  /** Derived figures are stale until the next rebuild succeeds. */
  needsRecalculation: boolean;
}

const NEEDS_RECALCULATION = 'needs_recalculation';

const FLAG_ORDER = new Map(FIFO_QUALITY_FLAGS.map((flag, index) => [flag, index]));

/** `FLAG_SEVERITIES` is ordered low → high, so its index is the ranking. */
function severityRank(severity: FlagSeverity): number {
  return FLAG_SEVERITIES.indexOf(severity);
}

/**
 * The pending-review surface: every data-quality defect, grouped, counted and ranked.
 *
 * Defects are never blocking, so this reports and returns — there is no failure path for a flagged
 * ledger. The pending-recalculation marker travels with the defects because both answer the same
 * question, and reading them apart would let the UI show a clean report over stale figures.
 */
export class GetFiscalIntegrityUseCase {
  private readonly taxCalculatorPort: ITaxCalculatorPort;
  private readonly userSettingsPort: IUserSettingsPort;
  private readonly freshnessService: FifoChainFreshnessService;
  private readonly priceBackfillStatusPort?: IPriceBackfillStatusPort;

  constructor(
    taxCalculatorPort: ITaxCalculatorPort,
    userSettingsPort: IUserSettingsPort,
    freshnessService: FifoChainFreshnessService,
    priceBackfillStatusPort?: IPriceBackfillStatusPort,
  ) {
    this.taxCalculatorPort = taxCalculatorPort;
    this.userSettingsPort = userSettingsPort;
    this.freshnessService = freshnessService;
    this.priceBackfillStatusPort = priceBackfillStatusPort;
  }

  public async execute(request: GetFiscalIntegrityRequest): Promise<FiscalIntegrityReport> {
    await this.freshnessService.ensureFresh();

    const [rows, pendingFlag, backfillAttempts] = await Promise.all([
      this.taxCalculatorPort.getDataQuality(request.accountId),
      this.userSettingsPort.getSetting(NEEDS_RECALCULATION),
      this.priceBackfillStatusPort ? this.priceBackfillStatusPort.getAll() : Promise.resolve([]),
    ]);

    const lookup = buildBackfillAttemptLookup(backfillAttempts);

    return {
      ...groupDefects(rows, lookup),
      needsRecalculation: pendingFlag === 'true',
    };
  }
}

interface BackfillAttemptLookup {
  readonly byAssetId: ReadonlyMap<string, PriceBackfillAttemptRecord>;
  readonly bySymbolUpper: ReadonlyMap<string, PriceBackfillAttemptRecord>;
}

function buildBackfillAttemptLookup(
  attempts: readonly PriceBackfillAttemptRecord[],
): BackfillAttemptLookup {
  const byAssetId = new Map<string, PriceBackfillAttemptRecord>();
  const bySymbolUpper = new Map<string, PriceBackfillAttemptRecord>();

  for (const attempt of attempts) {
    byAssetId.set(attempt.assetId, attempt);
    bySymbolUpper.set(attempt.symbol.toUpperCase(), attempt);
  }

  return { byAssetId, bySymbolUpper };
}

function resolveBackfillStatus(
  assetIdOrSymbol: string | null,
  lookup: BackfillAttemptLookup,
): PriceBackfillStatus {
  if (!assetIdOrSymbol) {
    return { kind: 'pending' };
  }

  const record =
    lookup.byAssetId.get(assetIdOrSymbol) ??
    lookup.bySymbolUpper.get(assetIdOrSymbol.toUpperCase());

  if (!record) {
    return { kind: 'pending' };
  }

  if (record.outcome === 'failed') {
    return {
      kind: 'failed',
      attempts: Math.max(1, record.attempts),
      lastAttemptAt: record.lastAttemptAt,
      lastErrorClass: record.lastErrorClass,
    };
  }

  return {
    kind: 'resolved',
    lastAttemptAt: record.lastAttemptAt,
  };
}

function enrichRow(
  row: FifoDataQualityRow,
  lookup: BackfillAttemptLookup,
): FiscalIntegrityRow {
  if (row.quality_flag !== 'MISSING_PRICE') {
    return row;
  }

  return {
    ...row,
    backfill_status: resolveBackfillStatus(row.asset_id, lookup),
  };
}

function groupDefects(
  rows: readonly FifoDataQualityRow[],
  lookup: BackfillAttemptLookup,
): Omit<FiscalIntegrityReport, 'needsRecalculation'> {
  const groups = new Map<FifoQualityFlag, FiscalIntegrityGroup>();

  for (const row of rows) {
    let group = groups.get(row.quality_flag);
    if (!group) {
      group = {
        quality_flag: row.quality_flag,
        // Read from the shared vocabulary rather than from the row: one ranking in the system, so a
        // row carrying a stale severity cannot present a high-severity defect as a minor one.
        severity: FLAG_SEVERITY[row.quality_flag],
        count: 0,
        pendingReview: 0,
        rows: [],
      };
      groups.set(row.quality_flag, group);
    }

    group.count += 1;
    if (row.pending_review) group.pendingReview += 1;
    group.rows.push(enrichRow(row, lookup));
  }

  const ordered = [...groups.values()].sort(
    (a, b) =>
      severityRank(b.severity) - severityRank(a.severity) ||
      (FLAG_ORDER.get(a.quality_flag) ?? 0) - (FLAG_ORDER.get(b.quality_flag) ?? 0),
  );

  return {
    groups: ordered,
    totalDefects: rows.length,
    pendingReview: ordered.reduce((sum, group) => sum + group.pendingReview, 0),
  };
}
