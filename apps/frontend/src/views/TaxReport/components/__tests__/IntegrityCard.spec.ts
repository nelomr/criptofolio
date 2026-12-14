/**
 * The Fiscal Hospital, sourced from the backend's data-quality view rather than inferred here.
 *
 * The card previously took a hand-built warning list with client-authored prose, which is what let
 * the real defect vocabulary go unreported entirely.
 */

import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { ClassValue } from 'clsx'
import IntegrityCard from '../IntegrityCard.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import { I18N_PORT_KEY } from '@/core/injectionKeys'
import { createFiscalIntegrityReport } from '@/core/infrastructure/adapters/demo/fixtures/fiscalFixtures'
import type {
  FiscalIntegrityDefectEntity,
  FiscalIntegrityGroupEntity,
  FiscalIntegrityReportEntity,
} from '@/core/domain/models/FiscalEntities'

vi.mock('@/lib/utils', () => ({ cn: (...args: ClassValue[]) => args.join(' ') }))

function failedMissingPriceRow(
  overrides: Partial<FiscalIntegrityDefectEntity> = {},
): FiscalIntegrityDefectEntity {
  return {
    qualityFlag: 'MISSING_PRICE',
    severity: 'medium',
    assetId: 'XRP',
    accountId: 'acc-kraken',
    txId: 'hash-a',
    occurredAt: '2026-01-25T00:00:00.000Z',
    detailKey: 'fifo_quality.missing_price.explanation',
    pendingReview: true,
    backfillStatus: {
      kind: 'failed',
      attempts: 3,
      lastAttemptAt: '2026-01-26T04:00:00.000Z',
      lastErrorClass: 'PAIR_UNSUPPORTED',
    },
    ...overrides,
  }
}

function group(
  overrides: Partial<FiscalIntegrityGroupEntity> = {},
): FiscalIntegrityGroupEntity {
  return {
    qualityFlag: 'MISSING_PRICE',
    severity: 'medium',
    count: 3,
    pendingReview: 3,
    rows: [
      failedMissingPriceRow({ txId: 'hash-a' }),
      failedMissingPriceRow({ txId: 'hash-b' }),
      failedMissingPriceRow({ txId: 'hash-c' }),
    ],
    ...overrides,
  }
}

function report(
  overrides: Partial<FiscalIntegrityReportEntity> = {},
): FiscalIntegrityReportEntity {
  return {
    groups: [group()],
    totalDefects: 3,
    pendingReview: 3,
    needsRecalculation: false,
    ...overrides,
  }
}

function mountCard(props: Record<string, unknown> = {}) {
  return mount(IntegrityCard, {
    props: { report: report(), isLoading: false, isRebuilding: false, ...props },
    global: {
      provide: {
        [I18N_PORT_KEY as symbol]: {
          translate: (key: string) => key,
          setLanguage: vi.fn(),
          getCurrentLanguage: vi.fn().mockReturnValue('en'),
        },
      },
    },
  })
}

describe('IntegrityCard — defects come from the backend, grouped', () => {
  it('reports each flag with its count and the assets affected', () => {
    const wrapper = mountCard()
    const entry = wrapper.get('[data-testid="integrity-group"]')

    expect(entry.text()).toContain('fifo_quality.missing_price.label')
    expect(entry.text()).toContain('3')
    expect(entry.text()).toContain('XRP')
  })

  it('states that flagged events are excluded from the tax base', () => {
    const wrapper = mountCard()

    expect(wrapper.text()).toContain('fifo_quality.missing_price.explanation')
  })

  it('shows a healthy state when the backend reports no defects', () => {
    const wrapper = mountCard({
      report: report({ groups: [], totalDefects: 0, pendingReview: 0 }),
    })

    expect(wrapper.text()).toContain('tax.integrity.healthy')
    expect(wrapper.find('[data-testid="integrity-group"]').exists()).toBe(false)
  })

  it('reports the pending-review count so the user is notified rather than blocked', () => {
    const wrapper = mountCard()

    expect(wrapper.get('[data-testid="integrity-pending-count"]').text()).toContain('3')
  })

  it('gives the highest severity present the most prominent weight', () => {
    const wrapper = mountCard({
      report: report({
        groups: [
          group({ qualityFlag: 'CUSTODY_RESIDUAL', severity: 'low', count: 9, pendingReview: 0 }),
          group({ qualityFlag: 'UNTRACKED_INFLOW', severity: 'high', count: 1, pendingReview: 1 }),
        ],
      }),
    })

    expect(wrapper.get('[data-testid="integrity-headline-severity"]').text()).toBe('high')
  })

  it('orders the groups worst first, not in the order they arrived', () => {
    const wrapper = mountCard({
      report: report({
        groups: [
          group({ qualityFlag: 'CUSTODY_RESIDUAL', severity: 'low' }),
          group({ qualityFlag: 'UNTRACKED_INFLOW', severity: 'high' }),
        ],
      }),
    })
    const severities = wrapper
      .findAll('[data-testid="integrity-group"]')
      .map((g) => g.attributes('data-severity'))

    expect(severities).toEqual(['high', 'low'])
  })

  it('renders official skeletons while loading', () => {
    const wrapper = mountCard({ isLoading: true, report: null })

    expect(wrapper.findAllComponents(Skeleton).length).toBeGreaterThan(0)
  })
})

describe('IntegrityCard — pending recalculation and the explicit rebuild', () => {
  it('indicates that derived figures are stale when a recalculation is pending', () => {
    const wrapper = mountCard({ report: report({ needsRecalculation: true }) })

    expect(wrapper.find('[data-testid="needs-recalculation"]').exists()).toBe(true)
  })

  it('offers the rebuild action when a recalculation is pending', async () => {
    const wrapper = mountCard({ report: report({ needsRecalculation: true }) })

    await wrapper.get('[data-testid="rebuild-action"]').trigger('click')

    expect(wrapper.emitted('rebuild')).toHaveLength(1)
  })

  it('shows no stale indicator when derived figures are current', () => {
    const wrapper = mountCard({ report: report({ needsRecalculation: false }) })

    expect(wrapper.find('[data-testid="needs-recalculation"]').exists()).toBe(false)
  })

  it('keeps the rebuild available on a healthy ledger, since it is an explicit retry', () => {
    const wrapper = mountCard({
      report: report({ groups: [], totalDefects: 0, pendingReview: 0 }),
    })

    expect(wrapper.find('[data-testid="rebuild-action"]').exists()).toBe(true)
  })

  it('disables the rebuild while one is already running', () => {
    const wrapper = mountCard({ isRebuilding: true })

    expect(wrapper.get('[data-testid="rebuild-action"]').attributes('disabled')).toBeDefined()
  })
})

describe('IntegrityCard — missing-price backfill differentiation and manual override CTA', () => {
  it('renders pending (or absent backfillStatus) MISSING_PRICE rows with bg-info-soft text-info, automatic-retry copy, no CTA, and excludes them from pendingReview', () => {
    const wrapper = mountCard({
      report: report({
        groups: [
          group({
            count: 2,
            pendingReview: 2,
            rows: [
              failedMissingPriceRow({
                assetId: 'ADA',
                txId: 'tx-pending',
                pendingReview: true,
                backfillStatus: { kind: 'pending' },
              }),
              {
                qualityFlag: 'MISSING_PRICE',
                severity: 'medium',
                assetId: 'DOT',
                accountId: 'acc-kraken',
                txId: 'tx-absent',
                occurredAt: '2026-02-01T00:00:00.000Z',
                detailKey: 'fifo_quality.missing_price.explanation',
                pendingReview: true,
              },
            ],
          }),
        ],
        totalDefects: 2,
        pendingReview: 2,
      }),
    })

    expect(wrapper.get('[data-testid="integrity-pending-count"]').text()).toContain('0')
    expect(wrapper.find('[data-testid="missing-price-override-cta"]').exists()).toBe(false)

    const rows = wrapper.findAll('[data-testid="missing-price-row"]')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      const badge = row.get('[data-testid="backfill-status-badge"]')
      expect(badge.classes()).toContain('bg-info-soft')
      expect(badge.classes()).toContain('text-info')
      expect(row.text()).toContain('tax.integrity.backfill_pending_desc')
    }
  })

  it('renders failed MISSING_PRICE rows with bg-warning-soft text-warning, mono attempts and lastAttemptAt, counts them in pendingReview, and emits editRow on outline CTA click', async () => {
    const wrapper = mountCard({
      report: report({
        groups: [
          group({
            count: 2,
            pendingReview: 2,
            rows: [
              failedMissingPriceRow({
                assetId: 'HBAR',
                txId: 'uuid-hbar-failed',
                backfillStatus: {
                  kind: 'failed',
                  attempts: 5,
                  lastAttemptAt: '2026-04-13T04:00:00.000Z',
                  lastErrorClass: 'PAIR_UNSUPPORTED',
                },
              }),
              failedMissingPriceRow({
                assetId: 'ADA',
                txId: 'tx-ada-pending',
                pendingReview: true,
                backfillStatus: { kind: 'pending' },
              }),
            ],
          }),
        ],
        totalDefects: 2,
        pendingReview: 2,
      }),
    })

    expect(wrapper.get('[data-testid="integrity-pending-count"]').text()).toContain('1')

    const failedRow = wrapper.get('[data-testid="missing-price-row"][data-backfill-status="failed"]')
    const badge = failedRow.get('[data-testid="backfill-status-badge"]')
    expect(badge.classes()).toContain('bg-warning-soft')
    expect(badge.classes()).toContain('text-warning')

    const attempts = failedRow.get('[data-testid="backfill-attempts"]')
    expect(attempts.text()).toBe('5')
    expect(attempts.classes()).toContain('font-mono')
    expect(attempts.classes()).toContain('tabular-nums')

    const lastAttempt = failedRow.get('[data-testid="backfill-last-attempt"]')
    expect(lastAttempt.text()).toBe('2026-04-13T04:00:00.000Z')
    expect(lastAttempt.classes()).toContain('font-mono')
    expect(lastAttempt.classes()).toContain('tabular-nums')

    const cta = failedRow.get('[data-testid="missing-price-override-cta"]')
    await cta.trigger('click')
    expect(wrapper.emitted('editRow')).toEqual([['uuid-hbar-failed']])
  })

  it('showcases both pending and failed MISSING_PRICE rows when rendering static demo fixtures', () => {
    const wrapper = mountCard({ report: createFiscalIntegrityReport() })

    const pendingRow = wrapper.find('[data-testid="missing-price-row"][data-backfill-status="pending"]')
    const failedRow = wrapper.find('[data-testid="missing-price-row"][data-backfill-status="failed"]')

    expect(pendingRow.exists()).toBe(true)
    expect(failedRow.exists()).toBe(true)
    expect(pendingRow.get('[data-testid="backfill-status-badge"]').classes()).toEqual(
      expect.arrayContaining(['bg-info-soft', 'text-info']),
    )
    expect(pendingRow.find('[data-testid="missing-price-override-cta"]').exists()).toBe(false)
    expect(failedRow.get('[data-testid="backfill-status-badge"]').classes()).toEqual(
      expect.arrayContaining(['bg-warning-soft', 'text-warning']),
    )
    expect(failedRow.find('[data-testid="missing-price-override-cta"]').exists()).toBe(true)
  })
})
