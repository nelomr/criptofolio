import { describe, it, expect, vi } from 'vitest';
import { PurgeAdvisorRunLogUC } from '../PurgeAdvisorRunLogUC.js';
import type { IAdvisorRunLogPort } from '../../../domain/ports/IAdvisorRunLogPort.js';

describe('PurgeAdvisorRunLogUC', () => {
  it('delegates to runLogPort.purgeRuns() and returns deletedCount', async () => {
    const purgeRuns = vi.fn(async () => ({ deletedCount: 7 }));
    const port: IAdvisorRunLogPort = {
      appendRun: vi.fn(async () => undefined),
      getMonthlyUsage: vi.fn(async () => []),
      purgeRuns,
    };

    const uc = new PurgeAdvisorRunLogUC(port);
    const result = await uc.execute();

    expect(purgeRuns).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ deletedCount: 7 });
  });
});
