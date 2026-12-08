import type { AssetPrice, GlobalMarketMetrics } from '@criptofolio/shared-types'
import type { IMarketDataPort } from '@/core/domain/ports/IMarketDataPort'
import type { DemoSessionState } from './DemoSessionState'

const TICK_INTERVAL_MS = 3000
/**
 * Deterministic cyclic subtle offsets expressed in basis points (1 bp = 0.01%).
 * Produces small realistic ticker movement without Math.random() or FX math.
 */
const CYCLIC_BASIS_POINTS: readonly number[] = [8, -5, 11, -7, 4, -9, 6, -3]

function formatPriceString(value: number, baselineRaw: string): string {
  const safeValue = value < 0 ? 0 : value
  const dotIndex = baselineRaw.indexOf('.')
  const decimals = dotIndex >= 0 ? Math.min(4, Math.max(2, baselineRaw.length - dotIndex - 1)) : 2
  return safeValue.toFixed(decimals)
}

export class DemoMarketDataAdapter implements IMarketDataPort {
  private readonly state: DemoSessionState

  constructor(state: DemoSessionState) {
    this.state = state
  }

  subscribeToStream(
    onPrice: (price: AssetPrice) => void,
    _onError?: (error: Event) => void,
  ): () => void {
    void _onError

    let tickIndex = 0
    let timerId: ReturnType<typeof setInterval> | null = setInterval(() => {
      const baselinePrices = this.state.getBaselinePrices()
      if (baselinePrices.length === 0) {
        return
      }

      const assetIndex = tickIndex % baselinePrices.length
      const cycle = Math.floor(tickIndex / baselinePrices.length)
      const baseline = baselinePrices[assetIndex]
      const bps =
        baseline.symbol === 'USDC'
          ? 0
          : CYCLIC_BASIS_POINTS[(cycle + assetIndex) % CYCLIC_BASIS_POINTS.length]

      const basePrice = Number(baseline.price)
      const baseChange = Number(baseline.change24hPercent)
      const adjustedPrice = basePrice + (basePrice * bps) / 10_000
      const adjustedChange = baseChange + bps / 100

      onPrice({
        symbol: baseline.symbol,
        currency: baseline.currency,
        price: formatPriceString(adjustedPrice, baseline.price),
        change24hPercent: adjustedChange.toFixed(2),
        provider: baseline.provider,
        timestamp: new Date().toISOString(),
      })

      tickIndex += 1
    }, TICK_INTERVAL_MS)

    return () => {
      if (timerId !== null) {
        clearInterval(timerId)
        timerId = null
      }
    }
  }

  async getGlobalMetrics(): Promise<GlobalMarketMetrics> {
    return this.state.getGlobalMarketMetrics()
  }
}
