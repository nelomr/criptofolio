import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { applyMigrations } from '@criptofolio/database';
import { ADVISOR_TOOL_NAMES } from '@criptofolio/shared-types';
import { SqliteAdvisorRunLogAdapter } from '../SqliteAdvisorRunLogAdapter.js';
import type {
  AdvisorRunReceiptDraft,
  PreRunAdvisorRunReceipt,
  ProfiledAdvisorRunReceipt,
} from '../../../domain/models/AdvisorRunReceipt.js';

function buildReceipt(overrides: Partial<ProfiledAdvisorRunReceipt> = {}): ProfiledAdvisorRunReceipt {
  return {
    kind: 'profiled',
    runId: 'run-1',
    threadId: 'thread-1',
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:00:05.000Z',
    providerId: 'anthropic',
    modelId: 'claude-x',
    toolsCalled: ['portfolio_summary', 'fiscal_integrity'],
    usage: { inputTokens: 120, outputTokens: 340 },
    executionProfile: 'metered',
    stepsUsed: 2,
    maxSteps: 5,
    ...overrides,
  };
}

interface RawRunRow {
  id: string;
  thread_id: string;
  started_at: string;
  finished_at: string | null;
  outcome: string;
  provider_id: string | null;
  model_id: string | null;
  tools_called: string;
  input_tokens: number | null;
  output_tokens: number | null;
  failure_code: string | null;
  execution_profile: string | null;
  steps_used: number | null;
  max_steps: number | null;
}

describe('SqliteAdvisorRunLogAdapter', () => {
  let db: DatabaseSync;
  let adapter: SqliteAdvisorRunLogAdapter;

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    applyMigrations(db);
    adapter = new SqliteAdvisorRunLogAdapter(db);
  });

  afterEach(() => {
    db.close();
  });

  function readRow(id: string): RawRunRow | undefined {
    return db.prepare('SELECT * FROM ai_advisor_runs WHERE id = ?').get(id) as RawRunRow | undefined;
  }

  it('projects a completed receipt onto one row, including execution_profile/steps_used/max_steps', async () => {
    const receipt = buildReceipt();
    await adapter.appendRun(receipt, { kind: 'completed' });

    const row = readRow('run-1');
    expect(row).toBeDefined();
    expect(row?.thread_id).toBe('thread-1');
    expect(row?.started_at).toBe('2026-01-01T00:00:00.000Z');
    expect(row?.finished_at).toBe('2026-01-01T00:00:05.000Z');
    expect(row?.outcome).toBe('completed');
    expect(row?.provider_id).toBe('anthropic');
    expect(row?.model_id).toBe('claude-x');
    expect(row?.input_tokens).toBe(120);
    expect(row?.output_tokens).toBe(340);
    expect(row?.execution_profile).toBe('metered');
    expect(row?.steps_used).toBe(2);
    expect(row?.max_steps).toBe(5);
    expect(row?.failure_code).toBeNull();
  });

  it('persists a failed outcome with its failure code', async () => {
    const receipt = buildReceipt({ runId: 'run-failed', providerId: undefined, modelId: undefined });
    await adapter.appendRun(receipt, { kind: 'failed', code: 'ALL_PROVIDERS_FAILED' });

    const row = readRow('run-failed');
    expect(row?.outcome).toBe('failed');
    expect(row?.failure_code).toBe('ALL_PROVIDERS_FAILED');
    expect(row?.provider_id).toBeNull();
    expect(row?.model_id).toBeNull();
  });

  it('persists a pre-run failure with SQL NULL for execution_profile, steps_used and max_steps', async () => {
    const receipt: PreRunAdvisorRunReceipt = {
      kind: 'pre-run',
      runId: 'run-pre-run',
      threadId: 'thread-1',
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:00:00.100Z',
      toolsCalled: [],
      usage: { inputTokens: 0, outputTokens: 0 },
    };
    await adapter.appendRun(receipt, { kind: 'failed', code: 'NO_MODEL_AVAILABLE' });

    const row = readRow('run-pre-run');
    expect(row?.outcome).toBe('failed');
    expect(row?.failure_code).toBe('NO_MODEL_AVAILABLE');
    expect(row?.execution_profile).toBeNull();
    expect(row?.steps_used).toBeNull();
    expect(row?.max_steps).toBeNull();
  });

  it('persists a refused outcome without inventing a text column for the reason', async () => {
    const receipt = buildReceipt({ runId: 'run-refused' });
    await adapter.appendRun(receipt, { kind: 'refused', reason: 'This request asks how to evade taxable gains.' });

    const row = readRow('run-refused');
    expect(row?.outcome).toBe('refused');
    const knownColumns = Object.keys(row as object);
    expect(knownColumns).not.toContain('refused_reason');
    expect(knownColumns).not.toContain('reason');
  });

  it('persists an aborted draft with a nullable execution_profile when the profile was never resolved', async () => {
    const draft: AdvisorRunReceiptDraft = {
      runId: 'run-aborted',
      threadId: 'thread-aborted',
      startedAt: '2026-01-01T00:00:00.000Z',
      toolsCalled: [],
    };
    await adapter.appendRun(draft, { kind: 'aborted' });

    const row = readRow('run-aborted');
    expect(row?.outcome).toBe('aborted');
    expect(row?.execution_profile).toBeNull();
    expect(row?.provider_id).toBeNull();
    expect(row?.steps_used).toBeNull();
    expect(row?.max_steps).toBeNull();
    expect(row?.tools_called).toBe('[]');
  });

  it('persists tools_called as a JSON array that round-trips through the shared tool-name enum', async () => {
    const receipt = buildReceipt({ runId: 'run-tools', toolsCalled: ['token_history', 'live_prices'] });
    await adapter.appendRun(receipt, { kind: 'completed' });

    const row = readRow('run-tools');
    const parsed: unknown = JSON.parse(row?.tools_called ?? '[]');
    expect(z.array(z.enum(ADVISOR_TOOL_NAMES)).parse(parsed)).toEqual(['token_history', 'live_prices']);
  });

  it('an unrecognized tool name stored in the column fails to parse through the shared enum', () => {
    db.prepare(
      `INSERT INTO ai_advisor_runs (id, thread_id, started_at, outcome, tools_called, execution_profile)
       VALUES ('run-corrupt', 'thread-1', '2026-01-01T00:00:00.000Z', 'completed', ?, 'metered')`,
    ).run(JSON.stringify(['portfolio_summary', 'not_a_real_tool']));

    const row = readRow('run-corrupt');
    const parsed: unknown = JSON.parse(row?.tools_called ?? '[]');
    expect(() => z.array(z.enum(ADVISOR_TOOL_NAMES)).parse(parsed)).toThrow();
  });

  it('writing the same runId twice leaves exactly one row (upsert)', async () => {
    await adapter.appendRun(buildReceipt({ runId: 'run-shared' }), { kind: 'completed' });
    await adapter.appendRun(buildReceipt({ runId: 'run-shared', stepsUsed: 4 }), { kind: 'completed' });

    const rows = db.prepare('SELECT * FROM ai_advisor_runs WHERE id = ?').all('run-shared');
    expect(rows).toHaveLength(1);
    const row = rows[0] as unknown as RawRunRow;
    expect(row.steps_used).toBe(4);
  });

  describe('getMonthlyUsage', () => {
    it('aggregates runs by YYYY-MM month and provider_id including null providers and null token counts', async () => {
      await adapter.appendRun(
        buildReceipt({
          runId: 'run-jan-anth-1',
          startedAt: '2026-01-10T10:00:00.000Z',
          providerId: 'anthropic',
          usage: { inputTokens: 100, outputTokens: 200 },
        }),
        { kind: 'completed' },
      );
      await adapter.appendRun(
        buildReceipt({
          runId: 'run-jan-anth-2',
          startedAt: '2026-01-20T12:00:00.000Z',
          providerId: 'anthropic',
          usage: { inputTokens: 50, outputTokens: 75 },
        }),
        { kind: 'completed' },
      );
      await adapter.appendRun(
        buildReceipt({
          runId: 'run-feb-openai',
          startedAt: '2026-02-05T08:00:00.000Z',
          providerId: 'openai',
          usage: { inputTokens: 300, outputTokens: 400 },
        }),
        { kind: 'completed' },
      );
      await adapter.appendRun(
        {
          runId: 'run-feb-aborted',
          threadId: 'thread-aborted',
          startedAt: '2026-02-06T08:00:00.000Z',
          toolsCalled: [],
        },
        { kind: 'aborted' },
      );

      const rows = await adapter.getMonthlyUsage();

      expect(rows).toEqual(
        expect.arrayContaining([
          { month: '2026-01', providerId: 'anthropic', runCount: 2, inputTokens: 150, outputTokens: 275 },
          { month: '2026-02', providerId: 'openai', runCount: 1, inputTokens: 300, outputTokens: 400 },
          { month: '2026-02', providerId: null, runCount: 1, inputTokens: 0, outputTokens: 0 },
        ]),
      );
      expect(rows).toHaveLength(3);
    });

    it('returns an empty array when ai_advisor_runs has no rows', async () => {
      expect(await adapter.getMonthlyUsage()).toEqual([]);
    });
  });

  describe('purgeRuns', () => {
    it('deletes all rows from ai_advisor_runs, returns deletedCount, and leaves ledger tables untouched', async () => {
      db.exec(`
        INSERT INTO assets (id, symbol) VALUES ('BTC', 'BTC');
        INSERT INTO accounts (id, name, type) VALUES ('acc-1', 'Kraken', 'exchange');
        INSERT INTO spot_transactions
          (id, id_hash, account_id, tx_type, asset_in_id, amount_in, total_fiat, price_fiat, fiat_currency, timestamp, status)
        VALUES ('tx-1', 'h-1', 'acc-1', 'DEPOSIT', 'BTC', '1.50000000', '45000.00', '30000.00', 'EUR', '2024-01-01T10:00:00Z', 'COMPLETED');
        INSERT INTO tax_lots
          (id, spot_transaction_id, asset_id, account_id, original_qty, remaining_qty,
           unit_cost_fiat, total_cost_fiat, fiat_currency, acquisition_timestamp, exchange_location, status)
        VALUES ('lot-1', 'tx-1', 'BTC', 'acc-1', '1.50000000', '1.50000000', '30000.00', '45000.00', 'EUR',
                '2024-01-01T10:00:00Z', 'Kraken', 'OPEN');
      `);
      const tableNames = (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
          .all() as Array<{ name: string }>
      )
        .map((r) => r.name)
        .filter((name) => name !== 'ai_advisor_runs');
      const dumpLedger = () =>
        JSON.stringify(tableNames.map((name) => [name, db.prepare(`SELECT * FROM "${name}"`).all()]));
      const before = dumpLedger();

      await adapter.appendRun(buildReceipt({ runId: 'run-1' }), { kind: 'completed' });
      await adapter.appendRun(buildReceipt({ runId: 'run-2' }), { kind: 'completed' });

      const result = await adapter.purgeRuns();

      expect(result).toEqual({ deletedCount: 2 });
      expect(await adapter.getMonthlyUsage()).toEqual([]);
      expect(dumpLedger()).toBe(before);
    });

    it('returns deletedCount 0 when ai_advisor_runs is already empty', async () => {
      expect(await adapter.purgeRuns()).toEqual({ deletedCount: 0 });
    });
  });
});
