/**
 * The pending-review surface: the rows a user can actually resolve, and the affordance to do it.
 *
 * Presentational only — the query and the mutation are injected by the owning view, so nothing here
 * reaches for a store.
 */

import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { ClassValue } from 'clsx'
import PendingValuesReview from '../PendingValuesReview.vue'
import Skeleton from '@/components/ui/skeleton/Skeleton.vue'
import { I18N_PORT_KEY } from '@/core/injectionKeys'
import type { FiscalIntegrityDefectEntity, FeePendingReviewEntity } from '@/core/domain/models/FiscalEntities'

vi.mock('@/lib/utils', () => ({ cn: (...args: ClassValue[]) => args.join(' ') }))

function defect(overrides: Partial<FiscalIntegrityDefectEntity> = {}): FiscalIntegrityDefectEntity {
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

function feeRow(overrides: Partial<FeePendingReviewEntity> = {}): FeePendingReviewEntity {
  return {
    idHash: 'fee-a',
    timestamp: '2026-02-10T00:00:00.000Z',
    reason: "could not verify Bitvavo's fee convention",
    ...overrides,
  }
}

function mountReview(props: Record<string, unknown>) {
  return mount(PendingValuesReview, {
    props: { rows: [defect()], isLoading: false, isSubmitting: false, ...props },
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

describe('PendingValuesReview', () => {
  it('lists a pending row with its asset and the defect that made it pending', () => {
    const wrapper = mountReview({})
    const row = wrapper.get('[data-testid="pending-row"]')

    expect(row.text()).toContain('XRP')
    expect(row.text()).toContain('fifo_quality.missing_price.label')
  })

  it('exposes an "edit row" affordance on a MISSING_PRICE row, not its own inline price form', () => {
    const wrapper = mountReview({})

    expect(wrapper.find('[data-testid="edit-row"]').exists()).toBe(true)
    // Superseded by the shared EditSpotTransactionDialog (design.md, "Revised after user
    // feedback"): a second UI touching the same field is exactly what this fix removes.
    expect(wrapper.find('[data-testid="price-input"]').exists()).toBe(false)
  })

  it('exposes a destination affordance on an UNTRACKED_INFLOW row', () => {
    const wrapper = mountReview({
      rows: [defect({ qualityFlag: 'UNTRACKED_INFLOW', severity: 'high' })],
    })

    expect(wrapper.find('[data-testid="assign-destination"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="edit-row"]').exists()).toBe(false)
  })

  it('emits the row identity to open the shared edit dialog, instead of declaring a price itself', async () => {
    const wrapper = mountReview({})

    await wrapper.get('[data-testid="edit-row"]').trigger('click')

    expect(wrapper.emitted('editRow')).toEqual([['hash-a']])
  })

  it('emits the declared destination account', async () => {
    const wrapper = mountReview({
      rows: [defect({ qualityFlag: 'UNTRACKED_INFLOW', severity: 'high' })],
      accounts: [{ id: 'acc-ledger', name: 'Ledger' }],
    })

    await wrapper.get('[data-testid="assign-destination"]').trigger('click')
    await wrapper.get('[data-testid="destination-select"]').setValue('acc-ledger')
    await wrapper.get('[data-testid="destination-submit"]').trigger('submit')

    expect(wrapper.emitted('assignDestination')).toEqual([
      [{ idHash: 'hash-a', counterpartyAccountId: 'acc-ledger' }],
    ])
  })

  it('states that pending rows are excluded from the tax base', () => {
    const wrapper = mountReview({})

    expect(wrapper.text()).toContain('tax.pending.excluded_notice')
  })

  it('reports an empty state rather than an empty list when nothing is pending', () => {
    const wrapper = mountReview({ rows: [] })

    expect(wrapper.find('[data-testid="pending-row"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('tax.pending.none')
  })

  it('renders official skeletons matching the row geometry while loading', () => {
    const wrapper = mountReview({ isLoading: true, rows: [] })
    const skeletons = wrapper.findAllComponents(Skeleton)

    expect(skeletons.length).toBeGreaterThan(0)
    // The loading placeholder must be the shared Skeleton, not a hand-rolled pulsing div.
    expect(wrapper.findAll('[data-testid="pending-skeleton"]').length).toBe(skeletons.length)
  })

  it('disables the affordance while a declaration is in flight', () => {
    const wrapper = mountReview({ isSubmitting: true })

    expect(wrapper.get('[data-testid="edit-row"]').attributes('disabled')).toBeDefined()
  })

  describe('a fee its source could not resolve', () => {
    it('lists it with its reason, distinctly from a price or destination defect', () => {
      const wrapper = mountReview({ rows: [], feePendingReviewRows: [feeRow()] })

      const row = wrapper.get('[data-testid="fee-pending-row"]')
      expect(row.text()).toContain("could not verify Bitvavo's fee convention")
    })

    it('offers no assignment affordance, since none exists for a fee yet', () => {
      const wrapper = mountReview({ rows: [], feePendingReviewRows: [feeRow()] })

      expect(wrapper.find('[data-testid="edit-row"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="assign-destination"]').exists()).toBe(false)
    })

    it('does not report the empty state when only a fee is pending', () => {
      const wrapper = mountReview({ rows: [], feePendingReviewRows: [feeRow()] })

      expect(wrapper.text()).not.toContain('tax.pending.none')
    })

    it('reports the empty state when neither a fee nor a price/destination is pending', () => {
      const wrapper = mountReview({ rows: [], feePendingReviewRows: [] })

      expect(wrapper.text()).toContain('tax.pending.none')
    })
  })

  describe('missing-price backfill status differentiation', () => {
    it('excludes pending (or absent backfillStatus) MISSING_PRICE rows from actionable rows, renders bg-info-soft text-info notice, and hides manual override CTA', () => {
      const wrapper = mountReview({
        rows: [
          defect({
            assetId: 'ADA',
            txId: 'hash-pending',
            pendingReview: true,
            backfillStatus: { kind: 'pending' },
          }),
          defect({
            assetId: 'DOT',
            txId: 'hash-absent',
            pendingReview: true,
            backfillStatus: undefined,
          }),
        ],
      })

      expect(wrapper.find('[data-testid="pending-row"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="edit-row"]').exists()).toBe(false)

      const transientRows = wrapper.findAll('[data-testid="transient-backfill-row"]')
      expect(transientRows).toHaveLength(2)
      for (const row of transientRows) {
        const badge = row.get('[data-testid="backfill-status-badge"]')
        expect(badge.classes()).toContain('bg-info-soft')
        expect(badge.classes()).toContain('text-info')
        expect(row.text()).toContain('tax.integrity.backfill_pending_desc')
      }
    })

    it('renders failed MISSING_PRICE rows with bg-warning-soft text-warning, mono attempts and lastAttemptAt, and manual override CTA', () => {
      const wrapper = mountReview({
        rows: [
          defect({
            assetId: 'HBAR',
            txId: 'hash-hbar',
            backfillStatus: {
              kind: 'failed',
              attempts: 5,
              lastAttemptAt: '2026-04-13T04:00:00.000Z',
              lastErrorClass: 'PAIR_UNSUPPORTED',
            },
          }),
        ],
      })

      const row = wrapper.get('[data-testid="pending-row"]')
      const badge = row.get('[data-testid="backfill-status-badge"]')
      expect(badge.classes()).toContain('bg-warning-soft')
      expect(badge.classes()).toContain('text-warning')

      const attempts = row.get('[data-testid="backfill-attempts"]')
      expect(attempts.text()).toBe('5')
      expect(attempts.classes()).toContain('font-mono')
      expect(attempts.classes()).toContain('tabular-nums')

      const lastAttempt = row.get('[data-testid="backfill-last-attempt"]')
      expect(lastAttempt.text()).toBe('2026-04-13T04:00:00.000Z')
      expect(lastAttempt.classes()).toContain('font-mono')
      expect(lastAttempt.classes()).toContain('tabular-nums')

      expect(row.find('[data-testid="edit-row"]').exists()).toBe(true)
    })
  })
})
