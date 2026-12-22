import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Money } from '@criptofolio/core-domain'
import {
  advisorAuditPurgeResponseSchema,
  advisorMonthlyUsageSchema,
  advisorStreamEventSchema,
  defaultExecutionProfiles,
  type AdvisorStreamEvent,
  type ModelChain,
  type SpotTransactionEditInput,
  type TransactionRow,
} from '@criptofolio/shared-types'
import type { I18nPort } from '@/core/domain/ports/I18nPort'
import type { AccountId, TransactionIdHash } from '@/core/domain/models/BrandedTypes'
import { DemoSessionState } from '../DemoSessionState'
import { DEMO_SPOT_TX_HASHES } from '../fixtures/fiscalFixtures'
import { DEMO_ACCOUNT_IDS } from '../fixtures/portfolioFixtures'
import { DemoTaxAdapter } from '../DemoTaxAdapter'
import { DemoSettingsAdapter } from '../DemoSettingsAdapter'
import { DemoVaultAdapter } from '../DemoVaultAdapter'
import { DemoAdvisorAdapter } from '../DemoAdvisorAdapter'
import { createDemoPorts } from '../index'

const { toastInfoMock } = vi.hoisted(() => ({
  toastInfoMock: vi.fn(),
}))

vi.mock('vue-sonner', () => ({
  toast: {
    info: toastInfoMock,
    success: vi.fn(),
    error: vi.fn(),
  },
}))

function createStubI18nPort(initialLocale = 'en'): I18nPort {
  let locale = initialLocale
  return {
    translate: vi.fn((key: string) => `[${locale}] ${key}`),
    setLocale: vi.fn((next: string) => {
      locale = next
    }),
    getLocale: vi.fn(() => locale),
    getSupportedLocales: () => [
      { code: 'en', labelKey: 'languages.en' },
      { code: 'es', labelKey: 'languages.es' },
    ],
  }
}

describe('DemoTaxAdapter', () => {
  let state: DemoSessionState
  let i18nPort: I18nPort
  let adapter: DemoTaxAdapter

  beforeEach(() => {
    toastInfoMock.mockClear()
    state = new DemoSessionState()
    i18nPort = createStubI18nPort('en')
    adapter = new DemoTaxAdapter(state, i18nPort)
  })

  it('reads spot, futures, derivatives, invalid transactions, years, report, and integrity', async () => {
    const spot = await adapter.getSpotTransactions()
    const futures = await adapter.getFuturesTransactions()
    const derivatives = await adapter.getFuturesDerivatives()
    const invalid = await adapter.getInvalidTransactions()
    const years = await adapter.getAvailableYears()
    const reportEur = await adapter.getReport(2026, 'FIFO')
    const integrityAll = await adapter.getFiscalIntegrity()
    const integrityBinance = await adapter.getFiscalIntegrity(DEMO_ACCOUNT_IDS.binance)

    expect(spot.length).toBeGreaterThanOrEqual(15)
    expect(futures.length).toBeGreaterThanOrEqual(4)
    expect(derivatives.length).toBeGreaterThanOrEqual(4)
    expect(invalid.length).toBeGreaterThanOrEqual(1)
    expect(years).toEqual(expect.arrayContaining([2026, 2025, 2024]))
    expect(reportEur.currency).toBe('EUR')
    expect(reportEur.method).toBe('FIFO')
    expect(integrityAll.pendingReview).toBe(2)
    expect(integrityBinance.totalDefects).toBe(1)

    state.setBaseCurrency('USD')
    const reportUsd = await adapter.getReport(2026, 'LIFO')
    expect(reportUsd.currency).toBe('USD')
    expect(reportUsd.method).toBe('LIFO')
  })

  it('applies and removes spot transaction overrides and reflects edits in exported CSV', async () => {
    const targetHash = DEMO_SPOT_TX_HASHES.hbarAirdrop2026 as TransactionIdHash
    const payload: SpotTransactionEditInput = {
      amount_in: { kind: 'UNCHANGED' },
      amount_out: { kind: 'UNCHANGED' },
      price_fiat: { kind: 'SET', value: '0.24', fiatCurrency: 'EUR' },
      total_fiat: { kind: 'SET', value: '300.00', },
      fee: { kind: 'NONE' },
      timestamp: { kind: 'UNCHANGED' },
      tx_type: { kind: 'UNCHANGED' },
    }

    const applied = await adapter.setSpotTransactionOverride(targetHash, payload)
    expect(applied.applied).toBe(1)
    expect(applied.balanceCheck).toEqual({ kind: 'CLEAN' })

    const updatedSpot = (await adapter.getSpotTransactions()).find((tx) => tx.idHash === targetHash)
    expect(updatedSpot?.override).toEqual({
      kind: 'ACTIVE',
      editedFields: expect.arrayContaining(['price_fiat', 'total_fiat', 'fee']),
    })
    expect(updatedSpot?.priceEur?.toString()).toBe('0.24')
    expect(updatedSpot?.totalEur?.toString()).toBe('300')

    const blob = await adapter.downloadReport(2026, 'csv')
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.type).toContain('text/csv')
    const csvText = await blob.text()
    expect(csvText).toContain('2026')
    expect(csvText).toContain('HBAR')
    expect(csvText).toContain('300')

    const removed = await adapter.removeSpotTransactionOverride(targetHash)
    expect(removed.applied).toBe(1)
    const restoredSpot = (await adapter.getSpotTransactions()).find((tx) => tx.idHash === targetHash)
    expect(restoredSpot?.override).toEqual({ kind: 'NONE' })
    expect(restoredSpot?.priceEur).toBeNull()
  })

  it('handles transfer destination overrides and transaction validation', async () => {
    const solHash = DEMO_SPOT_TX_HASHES.solTransfer2026 as TransactionIdHash
    const setRes = await adapter.setTransferDestinations([
      {
        idHash: solHash,
        counterpartyAccountId: DEMO_ACCOUNT_IDS.phantom as AccountId,
        note: 'Linked to Phantom Treasury',
      },
    ])
    expect(setRes.applied).toBe(1)
    expect(setRes.pendingReview).toBe(1)

    const removeRes = await adapter.removeTransferDestinations([solHash])
    expect(removeRes.applied).toBe(1)
    expect((await adapter.getFiscalIntegrity()).pendingReview).toBe(2)

    await adapter.validateTransaction({
      idHash: DEMO_SPOT_TX_HASHES.hbarAirdrop2026,
      priceEur: new Money('0.21'),
      totalEur: new Money('262.50'),
    })
    expect(await adapter.getInvalidTransactions()).toHaveLength(0)
  })

  it('imports transactions, uploads CSV files, and deletes market transactions in-memory', async () => {
    const beforeSpotCount = (await adapter.getSpotTransactions()).length
    const rows: TransactionRow[] = [
      {
        id: 'row-1',
        originalData: {},
        mappedData: {
          account_id: DEMO_ACCOUNT_IDS.kraken,
          timestamp: '2026-06-01T12:00:00.000Z',
          tx_type: 'BUY',
          asset_in: 'BTC',
          amount_in: '0.05',
          price_fiat: '84000.00',
          total_fiat: '4200.00',
          fiat_currency: 'EUR',
          fee_amount: '5.00',
          exchange: 'Kraken',
          metadata: {},
        },
        errors: [],
        hasError: false,
      },
      {
        id: 'row-2',
        originalData: {},
        mappedData: {
          timestamp: '2026-06-02T12:00:00.000Z',
          tx_type: 'BUY',
        },
        errors: ['ingestion.errors.financial_data_missing'],
        hasError: true,
      },
    ]

    const outcome = await adapter.importTransactions(rows, 'spot', 'UTC', 'generic')
    expect(outcome.status).toBe('success')
    expect(outcome.processedCount).toBe(1)
    expect(outcome.rejected).toHaveLength(1)
    expect((await adapter.getSpotTransactions()).length).toBe(beforeSpotCount + 1)

    const csvFile = new File(
      ['timestamp,type,symbol,amount,price_eur,total_eur,exchange\n2026-07-01T10:00:00Z,BUY,ETH,1.5,3000,4500,Kraken\n'],
      'demo-spot.csv',
      { type: 'text/csv' },
    )
    await adapter.uploadTaxFile(csvFile, 'spot')
    expect((await adapter.getSpotTransactions()).length).toBe(beforeSpotCount + 2)

    await adapter.deleteAllTransactions('spot')
    expect(await adapter.getSpotTransactions()).toHaveLength(0)

    await adapter.deleteAllTransactions('futures')
    expect(await adapter.getFuturesTransactions()).toHaveLength(0)
    expect(await adapter.getFuturesDerivatives()).toHaveLength(0)
  })

  it('suppresses external sync actions with localized demo toast notices without mutating state', async () => {
    const snapshotBefore = await adapter.getSpotTransactions()

    await expect(
      adapter.importWallet('ethereum', '0xfa4ef1c700000000000000000000000000001a2b'),
    ).resolves.toBeUndefined()
    await expect(adapter.syncWeb3()).resolves.toBeUndefined()

    expect(toastInfoMock).toHaveBeenCalledTimes(2)
    expect(toastInfoMock).toHaveBeenCalledWith('[en] demo.notice.externalSync')
    expect(await adapter.getSpotTransactions()).toHaveLength(snapshotBefore.length)
  })
})

describe('DemoSettingsAdapter', () => {
  let state: DemoSessionState
  let i18nPort: I18nPort
  let adapter: DemoSettingsAdapter

  beforeEach(() => {
    state = new DemoSessionState()
    i18nPort = createStubI18nPort('en')
    adapter = new DemoSettingsAdapter(state, i18nPort)
  })

  it('reads and updates language, baseCurrency, activeMarketProvider, and accounts', async () => {
    expect(await adapter.getLanguage()).toBe('en')
    await adapter.setLanguage('es')
    expect(await adapter.getLanguage()).toBe('es')
    expect(state.language).toBe('es')
    expect(i18nPort.setLocale).toHaveBeenCalledWith('es')

    expect(await adapter.getBaseCurrency()).toBe('EUR')
    await adapter.setBaseCurrency('USD')
    expect(await adapter.getBaseCurrency()).toBe('USD')
    expect(state.baseCurrency).toBe('USD')

    expect(await adapter.getActiveMarketProvider()).toBe('coingecko')
    await adapter.setActiveMarketProvider('binance')
    expect(await adapter.getActiveMarketProvider()).toBe('binance')

    const accountsBefore = await adapter.getSelectableAccounts()
    expect(accountsBefore.length).toBeGreaterThanOrEqual(4)
    await adapter.setSupportedAccounts([
      { value: DEMO_ACCOUNT_IDS.kraken, label: 'Kraken Desk' },
      { value: 'custom-venue-demo', label: 'Bit2Me' },
    ])
    const accountsAfter = await adapter.getSelectableAccounts()
    expect(accountsAfter).toHaveLength(2)
    expect(accountsAfter[0].name).toBe('Kraken Desk')
    expect(accountsAfter[1].id).toBe('custom-venue-demo')
  })

  it('returns static display exchange rate strings and supports set/sync without FX arithmetic', async () => {
    const usdEur = await adapter.getExchangeRate('USD', 'EUR')
    const eurUsd = await adapter.getExchangeRate('EUR', 'USD')
    expect(usdEur.rate).toBe('0.92')
    expect(usdEur.date).toBeTruthy()
    expect(eurUsd.rate).toBe('1.087')

    await adapter.setExchangeRate('USD', 'EUR', '0.95')
    expect((await adapter.getExchangeRate('USD', 'EUR')).rate).toBe('0.95')

    await adapter.syncExchangeRates()
    expect((await adapter.getExchangeRate('USD', 'EUR')).rate).toBe('0.92')
    expect((await adapter.getExchangeRate('EUR', 'USD')).rate).toBe('1.087')
  })
})

describe('DemoVaultAdapter', () => {
  let state: DemoSessionState
  let i18nPort: I18nPort
  let adapter: DemoVaultAdapter

  beforeEach(() => {
    toastInfoMock.mockClear()
    state = new DemoSessionState()
    i18nPort = createStubI18nPort('en')
    adapter = new DemoVaultAdapter(state, i18nPort)
  })

  it('rejects empty/whitespace passphrase, unlocks/locks cleanly, and reports demo_mode remember unavailability', async () => {
    const initialStatus = await adapter.getVaultStatus()
    expect(initialStatus.isUnlocked).toBe(false)
    expect(initialStatus.rememberOnDevice).toEqual({
      kind: 'unavailable',
      reason: 'demo_mode',
    })
    expect((await adapter.getProviders()).length).toBeGreaterThanOrEqual(6)

    await expect(adapter.unlockVault('')).rejects.toThrow()
    await expect(adapter.unlockVault('   ')).rejects.toThrow()
    expect((await adapter.getVaultStatus()).isUnlocked).toBe(false)

    await expect(adapter.unlockVault('demo-passphrase', true)).resolves.toBeUndefined()
    const unlockedStatus = await adapter.getVaultStatus()
    expect(unlockedStatus.isUnlocked).toBe(true)
    expect(unlockedStatus.rememberOnDevice).toEqual({
      kind: 'unavailable',
      reason: 'demo_mode',
    })
    expect(
      state
        .getAdvisorConfig()
        .providers.find((p) => p.id === 'openai')?.credential,
    ).toEqual({ kind: 'present' })

    await expect(adapter.setRememberOnDevice(true)).rejects.toThrow('KEYRING_UNAVAILABLE')
    await expect(adapter.setRememberOnDevice(false)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'demo_mode',
    })

    await expect(adapter.lockVault()).resolves.toBeUndefined()
    const lockedAgain = await adapter.getVaultStatus()
    expect(lockedAgain.isUnlocked).toBe(false)
    expect(lockedAgain.rememberOnDevice).toEqual({
      kind: 'unavailable',
      reason: 'demo_mode',
    })
    expect(
      state
        .getAdvisorConfig()
        .providers.find((p) => p.id === 'openai')?.credential,
    ).toEqual({ kind: 'locked' })

    // Idempotent when already locked
    await expect(adapter.lockVault()).resolves.toBeUndefined()
  })

  it('marks service configured on saveVaultKey without persisting secrets and emits toast notice', async () => {
    const secretPayload = { apiKey: 'demo-input-not-persisted', apiSecret: 'ephemeral-value' }
    const result = await adapter.saveVaultKey('coinbase', secretPayload)

    expect(result.message).toBeTruthy()
    expect(toastInfoMock).toHaveBeenCalledWith('[en] demo.notice.vaultSimulated')
    const status = await adapter.getVaultStatus()
    expect(status.configuredServices).toContain('coinbase')
    expect(status.enabledServices).toContain('coinbase')
    expect(JSON.stringify(state)).not.toContain('demo-input-not-persisted')
    expect(JSON.stringify(state)).not.toContain('ephemeral-value')

    const disabled = await adapter.toggleVaultProvider('coinbase', false)
    expect(disabled.enabled).toBe(false)
    expect((await adapter.getVaultStatus()).enabledServices).not.toContain('coinbase')

    const enabled = await adapter.toggleVaultProvider('coinbase', true)
    expect(enabled.enabled).toBe(true)
    expect((await adapter.getVaultStatus()).enabledServices).toContain('coinbase')
  })
})

describe('DemoAdvisorAdapter', () => {
  let state: DemoSessionState
  let i18nPort: I18nPort
  let adapter: DemoAdvisorAdapter

  beforeEach(() => {
    state = new DemoSessionState()
    i18nPort = createStubI18nPort('en')
    adapter = new DemoAdvisorAdapter(state, i18nPort, 1)
  })

  it('streams valid AdvisorStreamEvent sequence (tool-start -> tool-result -> token -> done) in EN and ES', async () => {
    const controllerEn = new AbortController()
    const eventsEn: AdvisorStreamEvent[] = []
    for await (const event of adapter.ask({ message: 'Show my portfolio risk' }, controllerEn.signal)) {
      expect(() => advisorStreamEventSchema.parse(event)).not.toThrow()
      eventsEn.push(event)
    }

    const kinds = eventsEn.map((e) => e.kind)
    expect(kinds[0]).toBe('tool-start')
    expect(kinds).toContain('tool-result')
    expect(kinds).toContain('token')
    expect(kinds[kinds.length - 1]).toBe('done')

    const textEn = eventsEn
      .filter((e): e is Extract<AdvisorStreamEvent, { kind: 'token' }> => e.kind === 'token')
      .map((e) => e.text)
      .join('')
    expect(textEn).toContain('Portfolio Risk')

    i18nPort.setLocale('es')
    const controllerEs = new AbortController()
    const eventsEs: AdvisorStreamEvent[] = []
    for await (const event of adapter.ask({ message: 'Analiza el riesgo de mi cartera' }, controllerEs.signal)) {
      expect(() => advisorStreamEventSchema.parse(event)).not.toThrow()
      eventsEs.push(event)
    }

    const textEs = eventsEs
      .filter((e): e is Extract<AdvisorStreamEvent, { kind: 'token' }> => e.kind === 'token')
      .map((e) => e.text)
      .join('')
    expect(textEs).toContain('Analisis de Riesgo')
  })

  it('stops cleanly when AbortSignal is already aborted or aborts mid-stream', async () => {
    const preAborted = new AbortController()
    preAborted.abort()
    const emptyEvents: AdvisorStreamEvent[] = []
    for await (const event of adapter.ask({ message: 'Portfolio summary' }, preAborted.signal)) {
      emptyEvents.push(event)
    }
    expect(emptyEvents).toHaveLength(0)

    const midAbortAdapter = new DemoAdvisorAdapter(state, i18nPort, 5)
    const midController = new AbortController()
    const partialEvents: AdvisorStreamEvent[] = []
    for await (const event of midAbortAdapter.ask({ message: 'Show portfolio allocation' }, midController.signal)) {
      partialEvents.push(event)
      if (partialEvents.length === 2) {
        midController.abort()
      }
    }
    expect(partialEvents.length).toBeLessThan(6)
    expect(partialEvents.some((e) => e.kind === 'done')).toBe(false)
  })

  it('reads and updates advisor model chain and execution profiles', async () => {
    const configBefore = await adapter.getConfig()
    expect(configBefore.chain.length).toBeGreaterThanOrEqual(1)

    const nextChain: ModelChain = [
      { providerId: 'ollama', modelId: 'qwen3:14b', contextWindow: 32768 },
    ]
    await adapter.setModelChain(nextChain)
    const configAfter = await adapter.getConfig()
    expect(configAfter.chain).toEqual(nextChain)

    const profiles = await adapter.getExecutionProfiles()
    expect(profiles.metered.maxSteps).toBeGreaterThan(0)

    const updatedProfiles = {
      ...defaultExecutionProfiles(),
      metered: {
        ...defaultExecutionProfiles().metered,
        maxSteps: 8,
      },
    }
    const saved = await adapter.setExecutionProfiles(updatedProfiles)
    expect(saved.metered.maxSteps).toBe(8)
    expect((await adapter.getExecutionProfiles()).metered.maxSteps).toBe(8)
  })

  it('serves seeded monthly usage across providers and clears audit rows in memory on purge', async () => {
    const initialUsage = await adapter.getMonthlyUsage()
    expect(() => advisorMonthlyUsageSchema.parse(initialUsage)).not.toThrow()
    expect(initialUsage.months.length).toBeGreaterThanOrEqual(2)
    const seededProviders = new Set(initialUsage.months.map((row) => row.providerId))
    expect(seededProviders.size).toBeGreaterThanOrEqual(2)

    const expectedDeleted = initialUsage.months.reduce((sum, row) => sum + row.runCount, 0)
    const purgeResult = await adapter.purgeRuns()
    expect(() => advisorAuditPurgeResponseSchema.parse(purgeResult)).not.toThrow()
    expect(purgeResult.deletedCount).toBe(expectedDeleted)

    const afterPurge = await adapter.getMonthlyUsage()
    expect(afterPurge.months).toEqual([])
    expect((await adapter.purgeRuns()).deletedCount).toBe(0)

    state.reset()
    expect((await adapter.getMonthlyUsage()).months).toEqual(initialUsage.months)
  })
})

describe('createDemoPorts barrel', () => {
  beforeEach(() => {
    toastInfoMock.mockClear()
  })

  it('wires all 8 demo ports onto one shared DemoSessionState and resets cleanly via demoControl', async () => {
    const i18nPort = createStubI18nPort('en')
    const bundle = createDemoPorts(i18nPort)

    expect(bundle.demoControl.isDemo).toBe(true)
    expect(bundle.portfolioPort).toBeDefined()
    expect(bundle.taxPort).toBeDefined()
    expect(bundle.walletPort).toBeDefined()
    expect(bundle.cryptoMetricsPort).toBeDefined()
    expect(bundle.settingsPort).toBeDefined()
    expect(bundle.vaultPort).toBeDefined()
    expect(bundle.advisorPort).toBeDefined()
    expect(bundle.marketDataPort).toBeDefined()

    // Mutate across settings, vault, and tax ports and observe shared state propagation
    await bundle.settingsPort.setBaseCurrency('USD')
    await bundle.settingsPort.setLanguage('es')
    await bundle.vaultPort.unlockVault('demo-secret')
    await bundle.taxPort.deleteAllTransactions('spot')

    expect((await bundle.portfolioPort.getSummary()).metrics.currency).toBe('USD')
    expect((await bundle.taxPort.getReport(2026, 'FIFO')).currency).toBe('USD')
    expect((await bundle.vaultPort.getVaultStatus()).isUnlocked).toBe(true)
    expect(await bundle.taxPort.getSpotTransactions()).toHaveLength(0)

    // Reset restores baseline fixtures across all ports
    bundle.demoControl.reset()

    expect(await bundle.settingsPort.getBaseCurrency()).toBe('EUR')
    expect(await bundle.settingsPort.getLanguage()).toBe('en')
    expect((await bundle.portfolioPort.getSummary()).metrics.currency).toBe('EUR')
    expect((await bundle.vaultPort.getVaultStatus()).isUnlocked).toBe(false)
    expect((await bundle.taxPort.getSpotTransactions()).length).toBeGreaterThanOrEqual(15)
    expect(i18nPort.setLocale).toHaveBeenLastCalledWith('en')
  })
})
