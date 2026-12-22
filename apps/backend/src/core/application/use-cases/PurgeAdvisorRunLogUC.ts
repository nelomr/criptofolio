import type { IAdvisorRunLogPort } from '../../domain/ports/IAdvisorRunLogPort.js';
import type { AdvisorRunLogPurgeResult } from '../../domain/models/AdvisorRunReceipt.js';

/**
 * PurgeAdvisorRunLogUC — Purges all audit rows from `ai_advisor_runs` via `IAdvisorRunLogPort`,
 * leaving financial ledger tables completely untouched.
 */
export class PurgeAdvisorRunLogUC {
  private readonly runLogPort: IAdvisorRunLogPort;

  constructor(runLogPort: IAdvisorRunLogPort) {
    this.runLogPort = runLogPort;
  }

  public async execute(): Promise<AdvisorRunLogPurgeResult> {
    return this.runLogPort.purgeRuns();
  }
}
