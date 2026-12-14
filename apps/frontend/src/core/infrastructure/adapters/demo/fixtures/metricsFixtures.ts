import type { FiatCurrency } from '@criptofolio/core-domain'
import {
  generateAssetColor,
  type AssetPrice,
  type GlobalMarketMetrics,
} from '@criptofolio/shared-types'
import type {
  AssetAllocationItem,
  CryptoKpis,
  DrawdownPoint,
  HeatmapDay,
  PerformanceMetrics,
  PerformancePoint,
  RiskMetrics,
  TimeRange,
  VolatilityHeatmapEntity,
} from '@/core/domain/ports/ICryptoMetricsPort'

export interface MetricsPerformanceBundle {
  history: PerformancePoint[]
  metrics: PerformanceMetrics
}

export interface MetricsAllocationBundle {
  items: AssetAllocationItem[]
  totalAssets: number
  hhiScore: number
}

export interface MetricsCurrencySnapshot {
  kpis: CryptoKpis
  performanceByRange: Record<TimeRange, MetricsPerformanceBundle>
  allocation: MetricsAllocationBundle
  heatmapByYear: Record<number, VolatilityHeatmapEntity>
  riskMetrics: RiskMetrics
  drawdownByRange: Record<TimeRange, DrawdownPoint[]>
}

interface RangeSeriesSpec {
  readonly points: number
  readonly stepMs: number
  readonly startEquity: number
  readonly endEquity: number
  readonly waveAmplitude: number
  readonly volatilityPercent: number
  readonly bestDayPercent: number
}

const ANCHOR_TS = Date.parse('2026-12-08T10:00:00.000Z')
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function buildRangeData(spec: RangeSeriesSpec): {
  performance: MetricsPerformanceBundle
  drawdown: DrawdownPoint[]
} {
  const history: PerformancePoint[] = []
  const drawdown: DrawdownPoint[] = []
  let peak = 0

  for (let i = 0; i < spec.points; i++) {
    const progress = spec.points === 1 ? 1 : i / (spec.points - 1)
    const ts = ANCHOR_TS - (spec.points - 1 - i) * spec.stepMs
    const timestampSeconds = Math.floor(ts / 1000)
    const dateStr = new Date(ts).toISOString().slice(0, 10)

    const baseLinear = spec.startEquity + (spec.endEquity - spec.startEquity) * progress
    const wave =
      i === 0 || i === spec.points - 1
        ? 0
        : Math.sin(i * 0.72) * spec.waveAmplitude + Math.cos(i * 1.31) * (spec.waveAmplitude * 0.45)

    const valueFiat = round2(Math.max(1000, baseLinear + wave))
    if (valueFiat > peak) peak = valueFiat
    const ddPct = peak > 0 ? round2(((valueFiat - peak) / peak) * 100) : 0
    const clampedDd = Math.min(0, ddPct)

    history.push({
      timestamp: timestampSeconds,
      dateStr,
      valueFiat,
      drawdownPercent: clampedDd,
    })
    drawdown.push({
      timestamp: timestampSeconds,
      dateStr,
      drawdownPercent: clampedDd,
    })
  }

  const returnFiat = round2(spec.endEquity - spec.startEquity)
  const returnPercent = round2(((spec.endEquity - spec.startEquity) / spec.startEquity) * 100)

  return {
    performance: {
      history,
      metrics: {
        returnFiat,
        returnPercent,
        volatilityPercent: spec.volatilityPercent,
        bestDayPercent: spec.bestDayPercent,
      },
    },
    drawdown,
  }
}

function buildDeterministicHeatmap(year: number, phaseOffset: number): VolatilityHeatmapEntity {
  const anchor = new Date(Date.UTC(year, 11, 8))
  let dow = anchor.getUTCDay()
  if (dow === 0) dow = 7
  const latestSunday = new Date(anchor.getTime() + (7 - dow) * DAY_MS)
  const firstMonday = new Date(latestSunday.getTime() - 104 * DAY_MS)

  const grid: (HeatmapDay | null)[][] = Array.from({ length: 7 }, () => Array(15).fill(null))
  let best = -Infinity
  let worst = Infinity
  let positiveDays = 0
  let totalDays = 0
  let sum = 0

  for (let w = 0; w < 15; w++) {
    for (let d = 0; d < 7; d++) {
      const idx = w * 7 + d
      const cur = new Date(firstMonday.getTime() + idx * DAY_MS)
      const dateStr = cur.toISOString().slice(0, 10)
      const raw =
        Math.sin((idx + phaseOffset) * 0.63) * 3.1 +
        Math.cos((idx + phaseOffset) * 1.19) * 1.85 +
        0.22
      const returnPercent = round2(raw)

      grid[d][w] = { dateStr, returnPercent }
      if (returnPercent > best) best = returnPercent
      if (returnPercent < worst) worst = returnPercent
      if (returnPercent >= 0) positiveDays += 1
      sum += returnPercent
      totalDays += 1
    }
  }

  return {
    grid,
    stats: {
      best: round2(best),
      worst: round2(worst),
      positiveDays,
      totalDays,
      avg: round2(sum / totalDays),
    },
  }
}

function buildCurrencySnapshot(
  currency: FiatCurrency,
  rangeSpecs: Record<TimeRange, RangeSeriesSpec>,
  kpis: CryptoKpis,
  allocationItems: AssetAllocationItem[],
  riskMetrics: RiskMetrics,
  heatmapOffset: number,
): MetricsCurrencySnapshot {
  const ranges: readonly TimeRange[] = ['1D', '1W', '1M', '1Y', '5Y', 'ALL']
  const performanceByRange = {} as Record<TimeRange, MetricsPerformanceBundle>
  const drawdownByRange = {} as Record<TimeRange, DrawdownPoint[]>

  for (const range of ranges) {
    const built = buildRangeData(rangeSpecs[range])
    performanceByRange[range] = built.performance
    drawdownByRange[range] = built.drawdown
  }

  return {
    kpis: { ...kpis, currency },
    performanceByRange,
    allocation: {
      items: allocationItems,
      totalAssets: allocationItems.length,
      hhiScore: 2807,
    },
    heatmapByYear: {
      2024: buildDeterministicHeatmap(2024, 3 + heatmapOffset),
      2025: buildDeterministicHeatmap(2025, 17 + heatmapOffset),
      2026: buildDeterministicHeatmap(2026, 31 + heatmapOffset),
    },
    riskMetrics: { ...riskMetrics, currency },
    drawdownByRange,
  }
}

export function createMetricsSnapshots(): Record<FiatCurrency, MetricsCurrencySnapshot> {
  const eurRanges: Record<TimeRange, RangeSeriesSpec> = {
    '1D': {
      points: 24,
      stepMs: HOUR_MS,
      startEquity: 155480,
      endEquity: 159052,
      waveAmplitude: 820,
      volatilityPercent: 1.42,
      bestDayPercent: 2.3,
    },
    '1W': {
      points: 14,
      stepMs: 12 * HOUR_MS,
      startEquity: 151920,
      endEquity: 159052,
      waveAmplitude: 1950,
      volatilityPercent: 2.85,
      bestDayPercent: 3.12,
    },
    '1M': {
      points: 30,
      stepMs: DAY_MS,
      startEquity: 143600,
      endEquity: 159052,
      waveAmplitude: 3800,
      volatilityPercent: 4.18,
      bestDayPercent: 4.65,
    },
    '1Y': {
      points: 52,
      stepMs: 7 * DAY_MS,
      startEquity: 112400,
      endEquity: 159052,
      waveAmplitude: 9400,
      volatilityPercent: 34.2,
      bestDayPercent: 6.48,
    },
    '5Y': {
      points: 60,
      stepMs: 30 * DAY_MS,
      startEquity: 64200,
      endEquity: 159052,
      waveAmplitude: 14800,
      volatilityPercent: 41.6,
      bestDayPercent: 8.92,
    },
    ALL: {
      points: 48,
      stepMs: 22 * DAY_MS,
      startEquity: 78500,
      endEquity: 159052,
      waveAmplitude: 12600,
      volatilityPercent: 38.4,
      bestDayPercent: 8.92,
    },
  }

  const usdRanges: Record<TimeRange, RangeSeriesSpec> = {
    '1D': {
      points: 24,
      stepMs: HOUR_MS,
      startEquity: 169006.76,
      endEquity: 172889.63,
      waveAmplitude: 890,
      volatilityPercent: 1.44,
      bestDayPercent: 2.3,
    },
    '1W': {
      points: 14,
      stepMs: 12 * HOUR_MS,
      startEquity: 165137.04,
      endEquity: 172889.63,
      waveAmplitude: 2120,
      volatilityPercent: 2.89,
      bestDayPercent: 3.12,
    },
    '1M': {
      points: 30,
      stepMs: DAY_MS,
      startEquity: 156093.2,
      endEquity: 172889.63,
      waveAmplitude: 4130,
      volatilityPercent: 4.21,
      bestDayPercent: 4.65,
    },
    '1Y': {
      points: 52,
      stepMs: 7 * DAY_MS,
      startEquity: 122178.8,
      endEquity: 172889.63,
      waveAmplitude: 10220,
      volatilityPercent: 34.6,
      bestDayPercent: 6.48,
    },
    '5Y': {
      points: 60,
      stepMs: 30 * DAY_MS,
      startEquity: 69785.4,
      endEquity: 172889.63,
      waveAmplitude: 16090,
      volatilityPercent: 41.9,
      bestDayPercent: 8.92,
    },
    ALL: {
      points: 48,
      stepMs: 22 * DAY_MS,
      startEquity: 85329.5,
      endEquity: 172889.63,
      waveAmplitude: 13700,
      volatilityPercent: 38.8,
      bestDayPercent: 8.92,
    },
  }

  const eurKpis: CryptoKpis = {
    totalEquityFiat: 159052,
    totalCostBasisFiat: 110812,
    totalUnrealizedPnlFiat: 47977.5,
    totalRealizedPnlFiat: 14680,
    allTimeHighFiat: 167420,
    maxDrawdownPercent: -14.8,
    annualizedVolatilityPercent: 34.2,
    sharpeRatio: 1.92,
    currency: 'EUR',
    excludedFlaggedLots: 1,
    totalRoiPercent: 56.54,
    totalRoiFiat: 62657.5,
    investedFiat: 110812,
    delta24hFiat: 3572,
    maxDrawdownFiat: -24778,
    recoveredFiat: 16410,
    winRatePercent: 72.4,
    totalTrades: 29,
    winningTrades: 21,
    losingTrades: 8,
    averageR: 2.34,
    bestAsset: {
      symbol: 'SOL',
      name: 'Solana',
      allocationPercent: 14.4,
      roiPercent: 97.5,
    },
    worstAsset: {
      symbol: 'ADA',
      name: 'Cardano',
      allocationPercent: 7.05,
      roiPercent: -15.0,
    },
    portfolioDispersion: 34.2,
  }

  const usdKpis: CryptoKpis = {
    totalEquityFiat: 172889.63,
    totalCostBasisFiat: 120452.17,
    totalUnrealizedPnlFiat: 52152.12,
    totalRealizedPnlFiat: 15957.16,
    allTimeHighFiat: 181985.54,
    maxDrawdownPercent: -14.8,
    annualizedVolatilityPercent: 34.6,
    sharpeRatio: 1.94,
    currency: 'USD',
    excludedFlaggedLots: 1,
    totalRoiPercent: 56.54,
    totalRoiFiat: 68109.28,
    investedFiat: 120452.17,
    delta24hFiat: 3882.87,
    maxDrawdownFiat: -26933.69,
    recoveredFiat: 17837.67,
    winRatePercent: 72.4,
    totalTrades: 29,
    winningTrades: 21,
    losingTrades: 8,
    averageR: 2.34,
    bestAsset: {
      symbol: 'SOL',
      name: 'Solana',
      allocationPercent: 14.4,
      roiPercent: 97.5,
    },
    worstAsset: {
      symbol: 'ADA',
      name: 'Cardano',
      allocationPercent: 7.05,
      roiPercent: -15.0,
    },
    portfolioDispersion: 34.6,
  }

  const eurAllocation: AssetAllocationItem[] = [
    {
      assetId: 'asset-btc-demo',
      symbol: 'BTC',
      name: 'Bitcoin',
      colorHex: generateAssetColor('BTC'),
      allocationPercent: 45.0,
      valueFiat: 71570,
      currency: 'EUR',
    },
    {
      assetId: 'asset-eth-demo',
      symbol: 'ETH',
      name: 'Ethereum',
      colorHex: generateAssetColor('ETH'),
      allocationPercent: 21.14,
      valueFiat: 33630,
      currency: 'EUR',
    },
    {
      assetId: 'asset-sol-demo',
      symbol: 'SOL',
      name: 'Solana',
      colorHex: generateAssetColor('SOL'),
      allocationPercent: 14.4,
      valueFiat: 22910,
      currency: 'EUR',
    },
    {
      assetId: 'asset-ada-demo',
      symbol: 'ADA',
      name: 'Cardano',
      colorHex: generateAssetColor('ADA'),
      allocationPercent: 7.05,
      valueFiat: 11220,
      currency: 'EUR',
    },
    {
      assetId: 'asset-usdc-demo',
      symbol: 'USDC',
      name: 'USD Coin',
      colorHex: generateAssetColor('USDC'),
      allocationPercent: 6.86,
      valueFiat: 10902,
      currency: 'EUR',
    },
    {
      assetId: 'asset-hbar-demo',
      symbol: 'HBAR',
      name: 'Hedera',
      colorHex: generateAssetColor('HBAR'),
      allocationPercent: 5.55,
      valueFiat: 8820,
      currency: 'EUR',
    },
  ]

  const usdAllocation: AssetAllocationItem[] = [
    {
      assetId: 'asset-btc-demo',
      symbol: 'BTC',
      name: 'Bitcoin',
      colorHex: generateAssetColor('BTC'),
      allocationPercent: 45.0,
      valueFiat: 77796.59,
      currency: 'USD',
    },
    {
      assetId: 'asset-eth-demo',
      symbol: 'ETH',
      name: 'Ethereum',
      colorHex: generateAssetColor('ETH'),
      allocationPercent: 21.14,
      valueFiat: 36555.81,
      currency: 'USD',
    },
    {
      assetId: 'asset-sol-demo',
      symbol: 'SOL',
      name: 'Solana',
      colorHex: generateAssetColor('SOL'),
      allocationPercent: 14.4,
      valueFiat: 24903.75,
      currency: 'USD',
    },
    {
      assetId: 'asset-ada-demo',
      symbol: 'ADA',
      name: 'Cardano',
      colorHex: generateAssetColor('ADA'),
      allocationPercent: 7.05,
      valueFiat: 12196.14,
      currency: 'USD',
    },
    {
      assetId: 'asset-usdc-demo',
      symbol: 'USDC',
      name: 'USD Coin',
      colorHex: generateAssetColor('USDC'),
      allocationPercent: 6.86,
      valueFiat: 11850,
      currency: 'USD',
    },
    {
      assetId: 'asset-hbar-demo',
      symbol: 'HBAR',
      name: 'Hedera',
      colorHex: generateAssetColor('HBAR'),
      allocationPercent: 5.55,
      valueFiat: 9587.34,
      currency: 'USD',
    },
  ]

  const eurRisk: RiskMetrics = {
    maxDrawdownPct: -14.8,
    annualizedVolatility: 34.2,
    sharpeRatio: 1.92,
    alpha: 8.4,
    beta: 0.88,
    currency: 'EUR',
    sortinoRatio: 2.68,
    calmarRatio: 3.12,
    history: [1.41, 1.52, 1.68, 1.61, 1.74, 1.85, 1.79, 1.88, 1.92],
  }

  const usdRisk: RiskMetrics = {
    maxDrawdownPct: -14.8,
    annualizedVolatility: 34.6,
    sharpeRatio: 1.94,
    alpha: 8.6,
    beta: 0.89,
    currency: 'USD',
    sortinoRatio: 2.71,
    calmarRatio: 3.15,
    history: [1.43, 1.54, 1.7, 1.63, 1.76, 1.87, 1.81, 1.9, 1.94],
  }

  return {
    EUR: buildCurrencySnapshot('EUR', eurRanges, eurKpis, eurAllocation, eurRisk, 0),
    USD: buildCurrencySnapshot('USD', usdRanges, usdKpis, usdAllocation, usdRisk, 2),
  }
}

export function createBaselinePrices(): AssetPrice[] {
  const timestamp = '2026-12-08T10:00:00.000Z'
  return [
    {
      symbol: 'BTC',
      currency: 'USD',
      price: '91525.40',
      change24hPercent: '2.45',
      provider: 'demo-feed',
      timestamp,
    },
    {
      symbol: 'ETH',
      currency: 'USD',
      price: '3206.65',
      change24hPercent: '1.82',
      provider: 'demo-feed',
      timestamp,
    },
    {
      symbol: 'SOL',
      currency: 'USD',
      price: '171.75',
      change24hPercent: '4.18',
      provider: 'demo-feed',
      timestamp,
    },
    {
      symbol: 'ADA',
      currency: 'USD',
      price: '0.74',
      change24hPercent: '-1.14',
      provider: 'demo-feed',
      timestamp,
    },
    {
      symbol: 'HBAR',
      currency: 'USD',
      price: '0.23',
      change24hPercent: '3.05',
      provider: 'demo-feed',
      timestamp,
    },
    {
      symbol: 'USDC',
      currency: 'USD',
      price: '1.00',
      change24hPercent: '0.01',
      provider: 'demo-feed',
      timestamp,
    },
  ]
}

export function createGlobalMarketMetrics(): GlobalMarketMetrics {
  return {
    totalMarketCapUsd: '3240000000000',
    marketCapChange24hPercent: '2.14',
    fearGreedIndex: 66,
    fearGreedLabel: 'Greed',
    topAssets: createBaselinePrices(),
    timestamp: '2026-12-08T10:00:00.000Z',
  }
}
