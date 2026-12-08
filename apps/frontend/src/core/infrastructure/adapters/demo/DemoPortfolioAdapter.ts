import type { ICryptoPortfolioPort } from '@/core/domain/ports/ICryptoPortfolioPort'
import type {
  CryptoAssetEntity,
  IngestionStatusEntity,
  PortfolioSummaryEntity,
  TokenHistoryEntity,
} from '@/core/domain/models/PortfolioEntities'
import type { DemoSessionState } from './DemoSessionState'

export class DemoPortfolioAdapter implements ICryptoPortfolioPort {
  private readonly state: DemoSessionState

  constructor(state: DemoSessionState) {
    this.state = state
  }

  async getSummary(currency?: string): Promise<PortfolioSummaryEntity> {
    return this.state.getPortfolioSummary(currency)
  }

  async getTokenDetails(symbol: string): Promise<CryptoAssetEntity> {
    return this.state.getTokenDetails(symbol)
  }

  async getTokenHistory(symbol: string): Promise<TokenHistoryEntity> {
    return this.state.getTokenHistory(symbol)
  }

  async getIngestionStatus(): Promise<IngestionStatusEntity> {
    const totalCount =
      this.state.spotTransactions.length + this.state.futuresTransactions.length

    return {
      status: 'success',
      progress: 100,
      message: `Demo ledger synchronized (${this.state.lastRebuildAt})`,
      processedCount: totalCount,
      totalCount,
    }
  }

  async triggerRebuild(): Promise<void> {
    this.state.markRebuilt()
  }
}
