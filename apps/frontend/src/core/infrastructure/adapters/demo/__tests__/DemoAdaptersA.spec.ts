import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Money } from '@criptofolio/core-domain'
import {
  AssetPriceSchema,
  GlobalMarketMetricsSchema,
  type AssetPrice,
} from '@criptofolio/shared-types'
import type { TimeRange } from '@/core/domain/ports/ICryptoMetricsPort'
import { DemoSessionState } from '../DemoSessionState'
import { DemoPortfolioAdapter } from '../DemoPortfolioAdapter'
import { DemoCryptoMetricsAdapter } from '../DemoCryptoMetricsAdapter'
import { DemoMarketDataAdapter } from '../DemoMarketDataAdapter'
import { DemoWalletAdapter } from '../DemoWalletAdapter'

describe('Demo Adapters A', () => {
  let state: DemoSessionState

  beforeEach(() => {
    state = new DemoSessionState()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('DemoPortfolioAdapter', () => {
    it('returns cloned pre-computed EUR/USD summaries respecting currency override and state.baseCurrency', async () => {
      const adapter = new DemoPortfolioAdapter(state)

      const defaultSummary = await adapter.getSummary()
      expect(defaultSummary.metrics.currency).toBe('EUR')
      expect(defaultSummary.holdings.length).toBeGreaterThanOrEqual(5)

      const usdSummary = await adapter.getSummary('USD')
      expect(usdSummary.metrics.currency).toBe('USD')
      expect(usdSummary.metrics.totalEquityFiat).not.toBe(defaultSummary.metrics.totalEquityFiat)

      // Mutating returned snapshot must not mutate session state
      defaultSummary.metrics.totalEquityFiat = -999
      defaultSummary.holdings[0].amount = 0
      const freshEur = await adapter.getSummary('EUR')
      expect(freshEur.metrics.totalEquityFiat).toBeGreaterThan(0)
      expect(freshEur.holdings[0].amount).toBeGreaterThan(0)

      // Switching base currency affects omitted currency calls
      state.setBaseCurrency('USD')
      const afterSwitch = await adapter.getSummary()
      expect(afterSwitch.metrics.currency).toBe('USD')
    })

    it('returns cloned token details and safe fallback for unknown symbols', async () => {
      const adapter = new DemoPortfolioAdapter(state)

      const btc = await adapter.getTokenDetails('btc')
      expect(btc.symbol).toBe('BTC')
      expect(btc.amount).toBeGreaterThan(0)
      expect(btc.currency).toBe('EUR')

      btc.amount = 999999
      const btcAgain = await adapter.getTokenDetails('BTC')
      expect(btcAgain.amount).not.toBe(999999)

      const unknown = await adapter.getTokenDetails('DOGE')
      expect(unknown.symbol).toBe('DOGE')
      expect(unknown.amount).toBe(0)
      expect(unknown.portfolioLocations).toEqual([])
    })

    it('returns cloned token history with Money/Date instances and empty fallback for unknown symbols', async () => {
      const adapter = new DemoPortfolioAdapter(state)

      const btcHistory = await adapter.getTokenHistory('BTC')
      expect(btcHistory.lots.length).toBeGreaterThan(0)
      expect(btcHistory.lots[0].date).toBeInstanceOf(Date)
      expect(btcHistory.lots[0].originalQty).toBeInstanceOf(Money)

      btcHistory.lots.pop()
      const freshHistory = await adapter.getTokenHistory('BTC')
      expect(freshHistory.lots.length).toBe(btcHistory.lots.length + 1)

      const unknownHistory = await adapter.getTokenHistory('NONEXISTENT')
      expect(unknownHistory).toEqual({ lots: [], history: {}, relocations: {} })
    })

    it('reports healthy ingestion status and updates lastRebuildAt on triggerRebuild()', async () => {
      const adapter = new DemoPortfolioAdapter(state)
      const beforeRebuildAt = state.lastRebuildAt
      state.fiscalIntegrity.needsRecalculation = true

      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-08T12:34:56.000Z'))

      await adapter.triggerRebuild()
      expect(state.lastRebuildAt).toBe('2026-12-08T12:34:56.000Z')
      expect(state.lastRebuildAt).not.toBe(beforeRebuildAt)
      expect(state.fiscalIntegrity.needsRecalculation).toBe(false)

      const status = await adapter.getIngestionStatus()
      expect(status.status).toBe('success')
      expect(status.progress).toBe(100)
      expect(status.processedCount).toBe(status.totalCount)
      expect(status.totalCount).toBeGreaterThan(0)
      expect(status.message).toContain(state.lastRebuildAt)
    })
  })

  describe('DemoCryptoMetricsAdapter', () => {
    it('returns pre-computed EUR/USD KPIs, allocation, and risk metrics as clones', async () => {
      const adapter = new DemoCryptoMetricsAdapter(state)

      const kpisEur = await adapter.getKpis('EUR')
      const kpisUsd = await adapter.getKpis('USD')
      expect(kpisEur.currency).toBe('EUR')
      expect(kpisUsd.currency).toBe('USD')
      expect(kpisUsd.totalEquityFiat).not.toBe(kpisEur.totalEquityFiat)

      kpisEur.totalEquityFiat = -1
      expect((await adapter.getKpis('EUR')).totalEquityFiat).toBeGreaterThan(0)

      const allocEur = await adapter.getAssetAllocation('EUR')
      const allocUsd = await adapter.getAssetAllocation('USD')
      expect(allocEur.totalAssets).toBe(allocEur.items.length)
      expect(allocEur.items[0].currency).toBe('EUR')
      expect(allocUsd.items[0].currency).toBe('USD')
      expect(allocEur.hhiScore).toBeGreaterThan(0)

      const riskEur = await adapter.getRiskMetrics('EUR')
      const riskUsd = await adapter.getRiskMetrics('USD')
      expect(riskEur.currency).toBe('EUR')
      expect(riskUsd.currency).toBe('USD')
      expect(riskEur.sharpeRatio).toBeGreaterThan(0)
    })

    it('returns performance history, drawdown curves, and volatility heatmaps for requested ranges and years', async () => {
      const adapter = new DemoCryptoMetricsAdapter(state)
      const ranges: TimeRange[] = ['1D', '1W', '1M', '1Y', '5Y', 'ALL']

      for (const range of ranges) {
        const perf = await adapter.getPerformanceHistory(range, 'EUR')
        expect(perf.history.length).toBeGreaterThan(0)
        expect(perf.metrics.returnFiat).not.toBeNull()

        const drawdown = await adapter.getDrawdownCurve(range, 'USD')
        expect(drawdown.length).toBe(perf.history.length)
        expect(drawdown.every((point) => point.drawdownPercent <= 0)).toBe(true)
      }

      const heatmap2026 = await adapter.getVolatilityHeatmap(2026, 'EUR')
      expect(heatmap2026.grid).toHaveLength(7)
      expect(heatmap2026.grid[0]).toHaveLength(15)
      expect(heatmap2026.stats.totalDays).toBe(105)

      const heatmap2025 = await adapter.getVolatilityHeatmap(2025, 'USD')
      expect(heatmap2025.grid).toHaveLength(7)
      expect(heatmap2025.stats.totalDays).toBe(105)
    })
  })

  describe('DemoMarketDataAdapter', () => {
    it('returns cloned global market metrics valid against GlobalMarketMetricsSchema', async () => {
      const adapter = new DemoMarketDataAdapter(state)

      const metrics = await adapter.getGlobalMetrics()
      expect(GlobalMarketMetricsSchema.safeParse(metrics).success).toBe(true)

      metrics.fearGreedIndex = 0
      const fresh = await adapter.getGlobalMetrics()
      expect(fresh.fearGreedIndex).not.toBe(0)
    })

    it('emits deterministic subtle price ticks every 3000ms and cleans up interval on unsubscribe', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-08T10:00:00.000Z'))

      const adapterA = new DemoMarketDataAdapter(state)
      const adapterB = new DemoMarketDataAdapter(new DemoSessionState())

      const ticksA: AssetPrice[] = []
      const ticksB: AssetPrice[] = []

      const unsubA = adapterA.subscribeToStream((price) => ticksA.push(price))
      const unsubB = adapterB.subscribeToStream((price) => ticksB.push(price))

      // Nothing emitted before 3000ms
      vi.advanceTimersByTime(2999)
      expect(ticksA).toHaveLength(0)

      // First tick at 3000ms
      vi.advanceTimersByTime(1)
      expect(ticksA).toHaveLength(1)
      expect(AssetPriceSchema.safeParse(ticksA[0]).success).toBe(true)

      // Advance two more intervals (total 9000ms -> 3 ticks)
      vi.advanceTimersByTime(6000)
      expect(ticksA).toHaveLength(3)
      expect(ticksB).toHaveLength(3)

      // Deterministic across instances (no Math.random())
      expect(ticksA).toEqual(ticksB)

      // Subtle delta compared to baseline price (within +/- 1%)
      const baselineBtc = Number(state.getBaselinePrices().find((p) => p.symbol === 'BTC')?.price)
      const emittedBtc = Number(ticksA[0].price)
      expect(ticksA[0].symbol).toBe('BTC')
      expect(Math.abs(emittedBtc - baselineBtc) / baselineBtc).toBeLessThan(0.01)

      // Unsubscribe clears interval cleanly — zero leaked ticks
      unsubA()
      unsubA() // double-unsubscribe is idempotent
      const countAtUnsub = ticksA.length
      vi.advanceTimersByTime(15_000)
      expect(ticksA).toHaveLength(countAtUnsub)
      expect(ticksB.length).toBeGreaterThan(countAtUnsub)

      unsubB()
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  describe('DemoWalletAdapter', () => {
    it('returns cloned wallets from session state', async () => {
      const adapter = new DemoWalletAdapter(state)

      const wallets = await adapter.getWallets()
      expect(wallets.length).toBeGreaterThanOrEqual(3)

      wallets[0].name = 'Mutated'
      const fresh = await adapter.getWallets()
      expect(fresh[0].name).not.toBe('Mutated')
    })

    it('parses structured CSV rows in memory and persists wallets into session state', async () => {
      const adapter = new DemoWalletAdapter(state)
      const initialCount = (await adapter.getWallets()).length

      const csvContent = [
        'wallet_name,wallet_type,blockchain,address',
        'Trezor Safe,COLD_WALLET,Ethereum,0xfa4ef1c700000000000000000000000000000081',
        'Trezor Safe,COLD_WALLET,Arbitrum,0xfa4ef1c700000000000000000000000000000082',
        'Rabby Desk,HOT_WALLET,Base,0xfa4ef1c700000000000000000000000000000083',
      ].join('\n')

      const file = new File([csvContent], 'treasury-wallets.csv', { type: 'text/csv' })
      const updated = await adapter.uploadWalletCsv(file)

      expect(updated).toHaveLength(initialCount + 2)
      const trezor = updated.find((w) => w.name === 'Trezor Safe')
      expect(trezor).toBeDefined()
      expect(trezor?.type).toBe('COLD_WALLET')
      expect(trezor?.chainAddresses).toHaveLength(2)

      const rabby = updated.find((w) => w.name === 'Rabby Desk')
      expect(rabby?.type).toBe('HOT_WALLET')
      expect(rabby?.chainAddresses[0].blockchain).toBe('Base')

      // Reset clears uploaded wallets
      state.reset()
      expect(await adapter.getWallets()).toHaveLength(initialCount)
    })

    it('falls back to a synthetic wallet derived from filename when CSV has no data rows', async () => {
      const adapter = new DemoWalletAdapter(state)
      const initialCount = (await adapter.getWallets()).length

      const file = new File(['wallet_name,wallet_type,blockchain,address\n'], 'hardware_backup.csv', {
        type: 'text/csv',
      })
      const updated = await adapter.uploadWalletCsv(file)

      expect(updated).toHaveLength(initialCount + 1)
      const added = updated[updated.length - 1]
      expect(added.name).toBe('hardware_backup')
      expect(added.chainAddresses).toHaveLength(1)
      expect(added.chainAddresses[0].address).toMatch(/^0xfa4ef1c7[0-9a-f]{32}$/)
    })
  })
})
