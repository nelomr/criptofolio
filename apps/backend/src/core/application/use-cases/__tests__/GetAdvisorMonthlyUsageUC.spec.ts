import { describe, it, expect, vi } from 'vitest';
import { GetAdvisorMonthlyUsageUC } from '../GetAdvisorMonthlyUsageUC.js';
import type { IAdvisorRunLogPort } from '../../../domain/ports/IAdvisorRunLogPort.js';
import type { AdvisorMonthlyUsageRow } from '../../../domain/models/AdvisorRunReceipt.js';

function makeRunLogPort(rows: AdvisorMonthlyUsageRow[]): IAdvisorRunLogPort {
  return {
    appendRun: vi.fn(async () => undefined),
    getMonthlyUsage: vi.fn(async () => rows),
    purgeRuns: vi.fn(async () => ({ deletedCount: 0 })),
  };
}

describe('GetAdvisorMonthlyUsageUC', () => {
  it('sorts rows by month DESC, then providerId ASC with null last', async () => {
    const unsorted: AdvisorMonthlyUsageRow[] = [
      { month: '2026-01', providerId: 'openai', runCount: 2, inputTokens: 100, outputTokens: 50 },
      { month: '2026-03', providerId: null, runCount: 1, inputTokens: 0, outputTokens: 0 },
      { month: '2026-03', providerId: 'openai', runCount: 3, inputTokens: 300, outputTokens: 200 },
      { month: '2026-03', providerId: 'anthropic', runCount: 4, inputTokens: 400, outputTokens: 250 },
      { month: '2026-02', providerId: 'ollama', runCount: 6, inputTokens: 600, outputTokens: 150 },
    ];
    const snapshot = [...unsorted];
    const port = makeRunLogPort(unsorted);
    const uc = new GetAdvisorMonthlyUsageUC(port);

    const result = await uc.execute();

    expect(result).toEqual({
      months: [
        { month: '2026-03', providerId: 'anthropic', runCount: 4, inputTokens: 400, outputTokens: 250 },
        { month: '2026-03', providerId: 'openai', runCount: 3, inputTokens: 300, outputTokens: 200 },
        { month: '2026-03', providerId: null, runCount: 1, inputTokens: 0, outputTokens: 0 },
        { month: '2026-02', providerId: 'ollama', runCount: 6, inputTokens: 600, outputTokens: 150 },
        { month: '2026-01', providerId: 'openai', runCount: 2, inputTokens: 100, outputTokens: 50 },
      ],
    });
    // Does not mutate the array returned by the port
    expect(unsorted).toEqual(snapshot);
  });

  it('returns an empty months array when no runs exist', async () => {
    const uc = new GetAdvisorMonthlyUsageUC(makeRunLogPort([]));
    expect(await uc.execute()).toEqual({ months: [] });
  });
});
