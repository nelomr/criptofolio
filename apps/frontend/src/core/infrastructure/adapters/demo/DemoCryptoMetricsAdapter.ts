import type {
  AssetAllocationItem,
  CryptoKpis,
  DrawdownPoint,
  ICryptoMetricsPort,
  PerformanceMetrics,
  PerformancePoint,
  RiskMetrics,
  TimeRange,
  VolatilityHeatmapEntity,
} from '@/core/domain/ports/ICryptoMetricsPort'
import type { DemoSessionState } from './DemoSessionState'

export class DemoCryptoMetricsAdapter implements ICryptoMetricsPort {
  private readonly state: DemoSessionState

  constructor(state: DemoSessionState) {
    this.state = state
  }

  async getKpis(currency?: string): Promise<CryptoKpis> {
    return this.state.getMetricsKpis(currency)
  }

  async getPerformanceHistory(
    range: TimeRange,
    currency?: string,
  ): Promise<{
    history: PerformancePoint[]
    metrics: PerformanceMetrics
  }> {
    return this.state.getPerformanceHistory(range, currency)
  }

  async getAssetAllocation(currency?: string): Promise<{
    items: AssetAllocationItem[]
    totalAssets: number
    hhiScore: number
  }> {
    return this.state.getAssetAllocation(currency)
  }

  async getVolatilityHeatmap(year: number, currency?: string): Promise<VolatilityHeatmapEntity> {
    return this.state.getVolatilityHeatmap(year, currency)
  }

  async getRiskMetrics(currency?: string): Promise<RiskMetrics> {
    return this.state.getRiskMetrics(currency)
  }

  async getDrawdownCurve(range: TimeRange, currency?: string): Promise<DrawdownPoint[]> {
    return this.state.getDrawdownCurve(range, currency)
  }
}
