import { describe, it, expect } from 'vitest'
import { ref } from 'vue'
import { usePortfolioMetrics } from '@/composables/usePortfolioMetrics'
import type { PortfolioMetricsEntity } from '@/core/domain/models/PortfolioEntities'

describe('usePortfolioMetrics — nullable cost-basis trust', () => {
  it('renders em-dash and neutral muted color when unrealized PnL and ROI are null', () => {
    const metrics = ref<PortfolioMetricsEntity | null>({
      totalEquityFiat: 250,
      totalCostBasisFiat: null,
      totalRealizedPnlFiat: 0,
      totalUnrealizedPnlFiat: null,
      totalPnlFiat: null,
      currency: 'EUR',
      roiPercentage: null,
      isBullish: false,
      realizedIsPositive: true,
      ratesIncomplete: false,
      pricesIncomplete: false,
      excludedFlaggedLots: 2,
    })

    const result = usePortfolioMetrics(metrics)

    expect(result.pnlValue.value).toBeNull()
    expect(result.roiPercentage.value).toBeNull()
    expect(result.roiFormatted.value).toBe('—')
    expect(result.roiColorClass.value).toBe('text-muted-foreground')
    expect(result.isBullish.value).toBe(false)
    expect(result.excludedFlaggedLots.value).toBe(2)
  })

  it('formats trusted ROI with sign and semantic color', () => {
    const metrics = ref<PortfolioMetricsEntity | null>({
      totalEquityFiat: 120000,
      totalCostBasisFiat: 50000,
      totalRealizedPnlFiat: 1000,
      totalUnrealizedPnlFiat: 10000,
      totalPnlFiat: 11000,
      currency: 'EUR',
      roiPercentage: 20,
      isBullish: true,
      realizedIsPositive: true,
      ratesIncomplete: false,
      pricesIncomplete: false,
      excludedFlaggedLots: 1,
    })

    const result = usePortfolioMetrics(metrics)

    expect(result.pnlValue.value).toBe(10000)
    expect(result.roiPercentage.value).toBe(20)
    expect(result.roiFormatted.value).toBe('+20.00%')
    expect(result.roiColorClass.value).toBe('text-profit')
    expect(result.excludedFlaggedLots.value).toBe(1)
  })
})
