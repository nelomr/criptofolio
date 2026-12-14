import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reactive, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { Money } from '@criptofolio/core-domain'
import TaxReportView from './TaxReportView.vue'
import TaxReportHeader from './components/TaxReportHeader.vue'
import TaxReportSummaryCards from './components/TaxReportSummaryCards.vue'
import IntegrityCard from './components/IntegrityCard.vue'
import PendingValuesReview from './components/PendingValuesReview.vue'
import EditSpotTransactionDialog from './components/EditSpotTransactionDialog.vue'
import { Tabs, TabsContent, TabsTrigger } from '@/components/ui/tabs'
import type { TransactionId } from '@/core/domain/models/BrandedTypes'
import type {
  FiscalIntegrityReportEntity,
  TaxTransactionEntity,
} from '@/core/domain/models/FiscalEntities'

const mockRoute = reactive<{ query: Record<string, string | undefined> }>({ query: {} })
const mockRouter = { replace: vi.fn() }

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => mockRoute,
    useRouter: () => mockRouter,
  }
})


// Mock the composable
vi.mock('./composables/useTaxReportPort', () => ({
  useTaxReportPort: () => ({
    isLoading: false,
    // A real ref, as the composable returns: a bare `{ value: null }` is truthy in the
    // template, so the currency statement rendered against an absent report.
    report: ref(null),
    metrics: { capitalGains: 100, yields: 200, totalLosses: 50, estimatedIrpf: 300 },
    warnings: [],
    availableYears: [2024],
    selectedYear: 2024,
    effectiveYear: 2024,
    syncWeb3: vi.fn(),
    uploadCsv: vi.fn(),
    clearData: vi.fn()
  })
}))

vi.mock('@/composables/useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

vi.mock('./composables/useWalletsPort', () => ({
  useWalletsPort: () => ({
    walletNames: ['All Wallets'],
    uploadWalletCsv: vi.fn(),
    isUploading: false
  })
}))

const spotTransactionsState = ref<TaxTransactionEntity[]>([])
const fiscalIntegrityState = ref<FiscalIntegrityReportEntity>({
  groups: [],
  totalDefects: 0,
  pendingReview: 0,
  needsRecalculation: false,
})

vi.mock('@/composables/queries/useTaxQueries', async () => {
  const vue = await import('vue')
  return {
    useSpotTransactionsQuery: vi.fn(() => ({ data: spotTransactionsState, isLoading: vue.ref(false) })),
    useFuturesTransactionsQuery: vi.fn(() => ({ data: vue.ref([]), isLoading: vue.ref(false) })),
    useFuturesDerivativesQuery: vi.fn(() => ({ data: vue.ref([]), isLoading: vue.ref(false) })),
    useTaxReportQuery: vi.fn(() => ({ data: vue.ref(null), isLoading: vue.ref(false) })),
    useAvailableYearsQuery: vi.fn(() => ({ data: vue.ref([2024]), isLoading: vue.ref(false) })),
    useFiscalIntegrityQuery: vi.fn(() => ({
      data: fiscalIntegrityState,
      isLoading: vue.ref(false),
      refresh: vi.fn(),
    })),
  }
})

const setSpotOverrideMutate = vi.fn()

vi.mock('@/composables/queries/useTaxMutations', async () => {
  const vue = await import('vue')
  const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isLoading: vue.ref(false) })
  return {
    useSetSpotTransactionOverrideMutation: vi.fn(() => ({
      mutate: setSpotOverrideMutate,
      mutateAsync: vi.fn(),
      isLoading: vue.ref(false),
    })),
    useRemoveSpotTransactionOverrideMutation: vi.fn(mutation),
    useSetTransferDestinationMutation: vi.fn(mutation),
  }
})

vi.mock('@/composables/queries/useSettingsQueries', async () => {
  const vue = await import('vue')
  return {
    useSelectableAccountsQuery: vi.fn(() => ({
      data: vue.ref([
        { id: 'kraken', name: 'Kraken', type: 'exchange', parentAccountId: null },
        { id: 'kraken:earn', name: 'Kraken / earn', type: 'exchange', parentAccountId: 'kraken' },
      ]),
      isLoading: vue.ref(false),
    })),
  }
})

vi.mock('@/composables/queries/usePortfolioQueries', async () => {
  const vue = await import('vue')
  return {
    useRebuildMutation: vi.fn(() => ({
      mutate: vi.fn(),
      mutateAsync: vi.fn(),
      isLoading: vue.ref(false),
    })),
  }
})

describe('TaxReportView.vue', () => {
  beforeEach(() => {
    mockRoute.query = {}
    mockRouter.replace.mockClear()
    spotTransactionsState.value = []
    fiscalIntegrityState.value = {
      groups: [],
      totalDefects: 0,
      pendingReview: 0,
      needsRecalculation: false,
    }
  })

  it('renders all dumb components', () => {
    const wrapper = mount(TaxReportView, {
      global: {
        stubs: {
          TaxReportHeader: true,
          TaxReportSummaryCards: true
        }
      }
    })

    expect(wrapper.findComponent(TaxReportHeader).exists()).toBe(true)
    expect(wrapper.findComponent(TaxReportSummaryCards).exists()).toBe(true)
    expect(wrapper.findComponent(IntegrityCard).exists()).toBe(true)
    expect(wrapper.findComponent(PendingValuesReview).exists()).toBe(true)
  })

  it('feeds the destination picker from the selectable-accounts query', () => {
    const wrapper = mount(TaxReportView, {
      global: { stubs: { TaxReportHeader: true, TaxReportSummaryCards: true } },
    })

    expect(wrapper.findComponent(PendingValuesReview).props('accounts')).toEqual([
      { id: 'kraken', name: 'Kraken' },
      { id: 'kraken:earn', name: 'Kraken / earn' },
    ])
  })

  it('renders only ledgers and report primary tabs without the legacy chat tab', () => {
    const wrapper = mount(TaxReportView)
    const content = wrapper.text()
    expect(content).toContain('tax.tabs.ledgers')
    expect(content).toContain('tax.tabs.report')
    expect(content).not.toContain('tax.tabs.chat')
    expect(content).not.toContain('tax.tabs.chat_dev')

    const triggerValues = wrapper
      .findAllComponents(TabsTrigger)
      .map((trigger) => trigger.props('value'))
    expect(triggerValues).toContain('ledgers')
    expect(triggerValues).toContain('report')
    expect(triggerValues).not.toContain('chat')

    const contentValues = wrapper
      .findAllComponents(TabsContent)
      .map((panel) => panel.props('value'))
    expect(contentValues).toContain('ledgers')
    expect(contentValues).toContain('report')
    expect(contentValues).not.toContain('chat')
  })

  it('defaults ?tab=chat query param to ledgers', () => {
    mockRoute.query = { tab: 'chat' }
    const wrapper = mount(TaxReportView, {
      global: { stubs: { TaxReportHeader: true, TaxReportSummaryCards: true } },
    })

    const primaryTabs = wrapper.findAllComponents(Tabs)[0]
    expect(primaryTabs?.props('modelValue')).toBe('ledgers')
  })

  it("opening a row from the pending-review panel opens the shared edit dialog with price_fiat pre-focused, instead of declaring a price itself", async () => {
    setSpotOverrideMutate.mockClear()
    const wrapper = mount(TaxReportView, {
      global: { stubs: { TaxReportHeader: true, TaxReportSummaryCards: true } },
    })

    wrapper.findComponent(PendingValuesReview).vm.$emit('editRow', 'hash-a')
    await wrapper.vm.$nextTick()

    // The panel no longer runs its own mutation — it only opens the same dialog the Ledgers
    // pencil opens (design.md, "Revised after user feedback").
    expect(setSpotOverrideMutate).not.toHaveBeenCalled()
    const dialog = wrapper.findComponent(EditSpotTransactionDialog)
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('initialFocusField')).toBe('price_fiat')
  })

  it('opening a row from the Ledgers pencil does not pre-focus price_fiat', async () => {
    const wrapper = mount(TaxReportView, {
      global: { stubs: { TaxReportHeader: true, TaxReportSummaryCards: true } },
    })

    const dialog = wrapper.findComponent(EditSpotTransactionDialog)
    expect(dialog.props('initialFocusField')).toBe(null)
  })

  it('resolves failed MISSING_PRICE CTA clicks from IntegrityCard against unfiltered spotData across years and real-backend UUID tx.id values', async () => {
    const tx2023Uuid = 'fa4ef1c7-0099-4000-8000-000000000099' as TransactionId
    const tx2023Hash = 'fa4ef1c700000000000000000000000000000000000000000000000000000999'
    const tx2023: TaxTransactionEntity = {
      id: tx2023Uuid,
      type: 'AIRDROP',
      symbol: 'HBAR',
      amount: new Money('500.00'),
      totalEur: null,
      priceEur: null,
      feeEur: null,
      timestamp: new Date('2023-05-10T10:00:00.000Z'),
      exchange: 'Ledger Vault',
      refId: 'HED-2023-01',
      idHash: tx2023Hash,
      fiatCurrency: 'EUR',
      override: { kind: 'NONE' },
    }
    // Active effectiveYear in mock is 2024, so filteredSpot excludes this 2023 row AND tx_id is the UUID (not idHash)
    spotTransactionsState.value = [tx2023]
    fiscalIntegrityState.value = {
      groups: [
        {
          qualityFlag: 'MISSING_PRICE',
          severity: 'medium',
          count: 1,
          pendingReview: 1,
          rows: [
            {
              qualityFlag: 'MISSING_PRICE',
              severity: 'medium',
              assetId: 'HBAR',
              accountId: 'acc-ledger',
              txId: tx2023Uuid,
              occurredAt: '2023-05-10T10:00:00.000Z',
              detailKey: 'fifo_quality.missing_price.explanation',
              pendingReview: true,
              backfillStatus: {
                kind: 'failed',
                attempts: 4,
                lastAttemptAt: '2026-04-13T04:00:00.000Z',
                lastErrorClass: 'PAIR_UNSUPPORTED',
              },
            },
          ],
        },
      ],
      totalDefects: 1,
      pendingReview: 1,
      needsRecalculation: false,
    }

    const wrapper = mount(TaxReportView, {
      global: { stubs: { TaxReportHeader: true, TaxReportSummaryCards: true } },
    })

    const cta = wrapper.get('[data-testid="missing-price-override-cta"]')
    await cta.trigger('click')
    await wrapper.vm.$nextTick()

    const dialog = wrapper.findComponent(EditSpotTransactionDialog)
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('initialFocusField')).toBe('price_fiat')
    expect(dialog.props('transaction')?.idHash).toBe(tx2023Hash)
  })
})
