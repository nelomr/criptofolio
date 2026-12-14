/**
 * In-place cost-basis trust UI states across Level 1 table cells and Asset Details Modal summary cards.
 *
 * Covers TRUSTED, PARTIAL, and UNTRUSTED states for:
 *  - CostBasisCell.vue
 *  - avg_cost column (via LotHierarchyTable.vue + columns.ts)
 *  - PerformanceCell.vue
 *  - TokenSummaryCards.vue
 */

import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import LotHierarchyTable from '../LotHierarchyTable.vue'
import CostBasisCell from '../table/cells/CostBasisCell.vue'
import PerformanceCell from '../table/cells/PerformanceCell.vue'
import TokenSummaryCards from '../modal/TokenSummaryCards.vue'
import { I18N_PORT_KEY } from '@/core/injectionKeys'
import type { HoldingEntity } from '@/core/domain/models/PortfolioEntities'
import type { AssetId } from '@/core/domain/models/BrandedTypes'
import type { I18nPort } from '@/core/domain/ports/I18nPort'

vi.mock('@tanstack/vue-virtual', () => ({
  useVirtualizer: () => ({
    value: {
      getVirtualItems: () => [{ index: 0, start: 0, end: 64, size: 64, key: '0' }],
      getTotalSize: () => 64,
    },
  }),
}))

vi.mock('@/components/ui/skeleton/Skeleton.vue', () => ({ default: { template: '<div></div>' } }))
vi.mock('@/components/common/CryptoIcon', () => ({ CryptoIcon: { template: '<div></div>' } }))

const i18n: I18nPort = {
  translate: (key: string, params?: Record<string, string>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
  setLocale: vi.fn(),
  getLocale: () => 'en',
  getSupportedLocales: () => [],
}

const provideI18n = { [I18N_PORT_KEY as unknown as string]: i18n }

const EMOJI = /\p{Extended_Pictographic}/u

function makeHolding(overrides: Partial<HoldingEntity> = {}): HoldingEntity {
  return {
    id: 'asset-btc' as AssetId,
    symbol: 'BTC',
    amount: 2,
    avgPriceFiat: 50000,
    currentValueFiat: 120000,
    costBasisFiat: 50000,
    unrealizedPnlFiat: 10000,
    pnlFiat: 10000,
    currency: 'EUR',
    portfolioLocations: ['Kraken'],
    costBasis: { kind: 'NATIVE', amount: '50000.00', currency: 'EUR' },
    basisTrust: { kind: 'TRUSTED' },
    ...overrides,
  }
}

describe('Level 1 holding cells — HoldingBasisTrust in-place states', () => {
  it('TRUSTED holding renders standard cells without any basis-trust warning badge', () => {
    const row = makeHolding({ basisTrust: { kind: 'TRUSTED' } })
    const wrapper = mount(LotHierarchyTable, {
      props: { data: [row] },
      global: { provide: provideI18n },
    })

    expect(wrapper.find('[data-testid="cost-basis-trust-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="avg-cost-trust-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="performance-trust-badge"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('120,000')
    expect(wrapper.text()).toContain('50,000')
  })

  it('PARTIAL holding shows trusted-lot figures with text-warning badges reporting excludedLotCount while preserving full equity', () => {
    const row = makeHolding({
      basisTrust: { kind: 'PARTIAL', excludedLotCount: 2, flags: ['MISSING_PRICE'] },
    })
    const wrapper = mount(LotHierarchyTable, {
      props: { data: [row] },
      global: { provide: provideI18n },
    })

    const costBadge = wrapper.get('[data-testid="cost-basis-trust-badge"]')
    const avgBadge = wrapper.get('[data-testid="avg-cost-trust-badge"]')
    const perfBadge = wrapper.get('[data-testid="performance-trust-badge"]')

    for (const badge of [costBadge, avgBadge, perfBadge]) {
      expect(badge.classes()).toContain('text-warning')
      expect(badge.classes()).toContain('bg-warning-soft')
      expect(badge.text()).toContain('2')
    }

    // Full equity across all open lots stays visible
    expect(wrapper.text()).toContain('120,000')
    // Trusted-lot cost basis and PnL stay visible
    expect(wrapper.text()).toContain('50,000')
    expect(wrapper.text()).toContain('10,000')
    expect(EMOJI.test(wrapper.text())).toBe(false)
  })

  it('UNTRUSTED holding renders em-dash and text-warning badge for basis/avg/PnL (never 0 or 0.00%) while preserving full equity', () => {
    const row = makeHolding({
      symbol: 'HBAR',
      amount: 1250,
      avgPriceFiat: null,
      currentValueFiat: 250,
      costBasisFiat: null,
      unrealizedPnlFiat: null,
      pnlFiat: null,
      costBasis: null,
      basisTrust: { kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['MISSING_FX_RATE'] },
    })

    const wrapper = mount(LotHierarchyTable, {
      props: { data: [row] },
      global: { provide: provideI18n },
    })

    expect(wrapper.get('[data-testid="cost-basis-withheld"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="avg-cost-withheld"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="performance-withheld"]').text()).toBe('—')

    for (const testId of ['cost-basis-trust-badge', 'avg-cost-trust-badge', 'performance-trust-badge']) {
      const badge = wrapper.get(`[data-testid="${testId}"]`)
      expect(badge.classes()).toContain('text-warning')
      expect(badge.classes()).toContain('bg-warning-soft')
    }

    // Market value cell still renders full equity across all open lots
    expect(wrapper.text()).toContain('250')
    // Never renders fabricated 0.00% ROI
    expect(wrapper.text()).not.toContain('0.00%')
    expect(EMOJI.test(wrapper.text())).toBe(false)
  })

  it('CostBasisCell standalone handles UNTRUSTED and PARTIAL cleanly', () => {
    const untrusted = mount(CostBasisCell, {
      props: {
        costBasis: null,
        basisTrust: { kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['MISSING_PRICE'] },
      },
      global: { provide: provideI18n },
    })
    expect(untrusted.get('[data-testid="cost-basis-withheld"]').text()).toBe('—')
    expect(untrusted.get('[data-testid="cost-basis-trust-badge"]').classes()).toContain('text-warning')

    const partial = mount(CostBasisCell, {
      props: {
        costBasis: { kind: 'NATIVE', amount: '50000.00', currency: 'EUR' },
        basisTrust: { kind: 'PARTIAL', excludedLotCount: 3, flags: ['CURRENCY_MISMATCH'] },
      },
      global: { provide: provideI18n },
    })
    expect(partial.text()).toContain('50,000')
    expect(partial.get('[data-testid="cost-basis-trust-badge"]').text()).toContain('3')
  })

  it('PerformanceCell standalone withholds PnL and ROI percentage on UNTRUSTED holding', () => {
    const wrapper = mount(PerformanceCell, {
      props: {
        row: makeHolding({
          costBasisFiat: null,
          unrealizedPnlFiat: null,
          pnlFiat: null,
          basisTrust: { kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['NEGATIVE_COST_BASIS'] },
        }),
      },
      global: { provide: provideI18n },
    })

    expect(wrapper.get('[data-testid="performance-withheld"]').text()).toBe('—')
    expect(wrapper.text()).not.toContain('0.00%')
    expect(wrapper.get('[data-testid="performance-trust-badge"]').classes()).toContain('text-warning')
  })
})

describe('TokenSummaryCards — Asset Details Modal cost-basis trust states', () => {
  it('TRUSTED asset renders standard Cost Basis and Unrealized PnL cards without trust badges', () => {
    const wrapper = mount(TokenSummaryCards, {
      props: { holding: makeHolding({ basisTrust: { kind: 'TRUSTED' } }) },
      global: { provide: provideI18n },
    })

    expect(wrapper.find('[data-testid="summary-cost-basis-trust-badge"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="summary-pnl-trust-badge"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('120,000')
    expect(wrapper.text()).toContain('50,000')
    expect(wrapper.text()).toContain('10,000')
  })

  it('PARTIAL asset displays trusted-lot figures paired with text-warning badges reporting excludedLotCount and full Market Value', () => {
    const wrapper = mount(TokenSummaryCards, {
      props: {
        holding: makeHolding({
          basisTrust: { kind: 'PARTIAL', excludedLotCount: 2, flags: ['MISSING_PRICE'] },
        }),
      },
      global: { provide: provideI18n },
    })

    const costBadge = wrapper.get('[data-testid="summary-cost-basis-trust-badge"]')
    const pnlBadge = wrapper.get('[data-testid="summary-pnl-trust-badge"]')

    expect(costBadge.classes()).toContain('text-warning')
    expect(costBadge.text()).toContain('2')
    expect(pnlBadge.classes()).toContain('text-warning')
    expect(pnlBadge.text()).toContain('2')
    expect(wrapper.text()).toContain('120,000')
    expect(wrapper.text()).toContain('50,000')
    expect(wrapper.text()).toContain('10,000')
    expect(EMOJI.test(wrapper.text())).toBe(false)
  })

  it('UNTRUSTED asset renders em-dash and text-warning badges (never 0 or profit styling) while keeping full Market Value', () => {
    const wrapper = mount(TokenSummaryCards, {
      props: {
        holding: makeHolding({
          symbol: 'HBAR',
          amount: 1250,
          currentValueFiat: 250,
          avgPriceFiat: null,
          costBasisFiat: null,
          unrealizedPnlFiat: null,
          pnlFiat: null,
          costBasis: null,
          basisTrust: { kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['NEGATIVE_COST_BASIS'] },
        }),
      },
      global: { provide: provideI18n },
    })

    expect(wrapper.get('[data-testid="summary-cost-basis-value"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="summary-pnl-value"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="summary-pnl-value"]').classes()).not.toContain('text-profit')
    expect(wrapper.get('[data-testid="summary-cost-basis-trust-badge"]').classes()).toContain('text-warning')
    expect(wrapper.get('[data-testid="summary-pnl-trust-badge"]').classes()).toContain('text-warning')
    expect(wrapper.text()).toContain('250')
    expect(wrapper.text()).not.toContain('€0.00')
    expect(wrapper.text()).not.toContain('$0.00')
    expect(wrapper.text()).not.toContain('0.00%')
    expect(EMOJI.test(wrapper.text())).toBe(false)
  })
})
