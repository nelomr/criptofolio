import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GOLDEN_DATASET, GOLDEN_DATASET_VERSION } from '../goldenDataset.js';
import { parseEvalCliArgs, runLiveEvals } from '../runLiveEvals.js';

describe('runLiveEvals opt-in local CLI', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('parses --profile local and --profile metered CLI arguments cleanly', () => {
    const localCfg = parseEvalCliArgs(['--profile', 'local', '--model', 'qwen2.5:14b', '--locale', 'es'], {});
    expect(localCfg.profile).toBe('local');
    expect(localCfg.providerId).toBe('ollama');
    expect(localCfg.modelId).toBe('qwen2.5:14b');
    expect(localCfg.localeFilter).toBe('es');

    const meteredCfg = parseEvalCliArgs(
      ['--profile', 'metered', '--provider', 'openai', '--model', 'gpt-4o-mini'],
      { OPENAI_API_KEY: 'synth-test-token' },
    );
    expect(meteredCfg.profile).toBe('metered');
    expect(meteredCfg.providerId).toBe('openai');
    expect(meteredCfg.modelId).toBe('gpt-4o-mini');
    expect(meteredCfg.apiKey).toBe('synth-test-token');
  });

  it('writes structured JSON reports (eval-<timestamp>.json + latest.json) with zero ledger DB touches', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'advisor-evals-test-'));
    tempDirs.push(outDir);
    const fakeLedgerPath = join(outDir, 'criptofolio_ledger.db');

    const sampleCase = GOLDEN_DATASET[0];
    if (sampleCase === undefined) throw new Error('expected at least one golden case');

    const cliConfig = parseEvalCliArgs(['--profile', 'local', '--out-dir', outDir], {});
    const summary = await runLiveEvals({
      cliConfig,
      cases: [sampleCase],
      now: () => new Date('2026-04-12T12:00:00.000Z'),
      turnRunner: async () => ({
        outcome: 'completed',
        answer: sampleCase.mockExecution.modelResponseText,
        toolsCalled: ['portfolio_summary'],
        toolResults: [
          {
            toolName: 'portfolio_summary',
            result: {
              kind: 'ok',
              payload: {
                metrics: {
                  ratesIncomplete: false,
                  pricesIncomplete: false,
                  excludedFlaggedLots: 0,
                  totalEquityFiat: '142500.00',
                  totalCostBasisFiat: '100000.00',
                  totalRealizedPnlFiat: '1234.56',
                  totalUnrealizedPnlFiat: '42500.00',
                  totalPnlFiat: '43734.56',
                  currency: 'EUR',
                },
                ranked: [
                  { symbol: 'BTC', currentValueFiat: '112500.00' },
                  { symbol: 'ETH', currentValueFiat: '25000.00' },
                  { symbol: 'USDC', currentValueFiat: '5000.00' },
                ],
              },
            },
          },
        ],
        disclaimer: false,
        figuresIncomplete: false,
      }),
    });

    expect(summary.datasetVersion).toBe(GOLDEN_DATASET_VERSION);
    expect(summary.totalCount).toBe(1);
    expect(summary.passedCount).toBe(1);
    expect(summary.failedCount).toBe(0);
    expect(existsSync(summary.reportPath)).toBe(true);
    expect(existsSync(summary.latestPath)).toBe(true);
    expect(existsSync(fakeLedgerPath)).toBe(false);

    const persistedLatest = JSON.parse(readFileSync(summary.latestPath, 'utf8')) as {
      datasetVersion: string;
      passedCount: number;
    };
    expect(persistedLatest.datasetVersion).toBe(GOLDEN_DATASET_VERSION);
    expect(persistedLatest.passedCount).toBe(1);
  });

  it('keeps eval:advisor strictly opt-in (absent from root and backend test scripts and CI workflow)', () => {
    const rootPkg = readFileSync(new URL('../../../../../../../../package.json', import.meta.url), 'utf8');
    const backendPkg = readFileSync(new URL('../../../../../../package.json', import.meta.url), 'utf8');
    const gitignore = readFileSync(new URL('../../../../../../../../.gitignore', import.meta.url), 'utf8');
    const ciWorkflow = readFileSync(
      new URL('../../../../../../../../.github/workflows/ci.yml', import.meta.url),
      'utf8',
    );

    expect(gitignore).toContain('data/advisor-evals/');
    expect(JSON.parse(rootPkg).scripts['eval:advisor']).toBeDefined();
    expect(JSON.parse(rootPkg).scripts.test).not.toContain('eval:advisor');
    expect(JSON.parse(backendPkg).scripts['eval:advisor']).toBeDefined();
    expect(JSON.parse(backendPkg).scripts.test).not.toContain('eval:advisor');
    expect(ciWorkflow).not.toContain('eval:advisor');
  });
});
