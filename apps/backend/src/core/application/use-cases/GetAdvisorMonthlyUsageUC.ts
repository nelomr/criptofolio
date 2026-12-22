import type { IAdvisorRunLogPort } from '../../domain/ports/IAdvisorRunLogPort.js';
import type { AdvisorMonthlyUsageRow } from '../../domain/models/AdvisorRunReceipt.js';

function compareMonthlyUsageRows(a: AdvisorMonthlyUsageRow, b: AdvisorMonthlyUsageRow): number {
  if (a.month !== b.month) {
    return a.month > b.month ? -1 : 1;
  }
  if (a.providerId === b.providerId) return 0;
  if (a.providerId === null) return 1;
  if (b.providerId === null) return -1;
  return a.providerId < b.providerId ? -1 : 1;
}

/**
 * GetAdvisorMonthlyUsageUC — Returns content-free monthly per-provider usage aggregates over
 * `ai_advisor_runs`, sorted newest month first then providerId ascending (with null last).
 *
 * Sorting lives here in TypeScript rather than in SQL so `SqliteAdvisorRunLogAdapter` stays free
 * of SQL ordering clauses (`aiSubtreeSourceScan` invariant).
 */
export class GetAdvisorMonthlyUsageUC {
  private readonly runLogPort: IAdvisorRunLogPort;

  constructor(runLogPort: IAdvisorRunLogPort) {
    this.runLogPort = runLogPort;
  }

  public async execute(): Promise<{ months: AdvisorMonthlyUsageRow[] }> {
    const rows = await this.runLogPort.getMonthlyUsage();
    return { months: [...rows].sort(compareMonthlyUsageRows) };
  }
}
