import { Money, type FiatCurrency } from '@criptofolio/core-domain'
import type {
  AdvisorAuditPurgeResponse,
  AdvisorMonthlyUsage,
  AdvisorMonthlyUsageRow,
  AiProviderId,
  AssetPrice,
  ExecutionProfiles,
  GlobalMarketMetrics,
  ModelChain,
  SpotTransactionEditInput,
} from '@criptofolio/shared-types'
import type { SelectableAccountEntity } from '@/core/domain/models/AccountEntities'
import type { AdvisorConfig } from '@/core/domain/models/AdvisorEntities'
import type { AssetId, TransactionIdHash } from '@/core/domain/models/BrandedTypes'
import type {
  FiscalIntegrityReportEntity,
  MaterializationSummaryEntity,
  OverrideOutcomeEntity,
  SpotOverrideOutcomeEntity,
  TaxDerivativeEntity,
  TaxReportEntity,
  TaxTransactionEntity,
  TaxTransactionType,
} from '@/core/domain/models/FiscalEntities'
import type {
  CryptoAssetEntity,
  LogicalWalletEntity,
  PortfolioSummaryEntity,
  TokenHistoryEntity,
} from '@/core/domain/models/PortfolioEntities'
import type { VaultProvider } from '@/core/domain/models/VaultEntities'
import type {
  CryptoKpis,
  DrawdownPoint,
  RiskMetrics,
  TimeRange,
  VolatilityHeatmapEntity,
} from '@/core/domain/ports/ICryptoMetricsPort'
import type { TransferDestinationInput } from '@/core/domain/ports/ITaxPort'
import type { VaultStatusResponse } from '@/core/domain/ports/IVaultPort'
import {
  createInitialAdvisorConfig,
  createInitialAdvisorMonthlyUsage,
  createInitialExecutionProfiles,
  type DemoLocale,
} from './fixtures/advisorFixtures'
import {
  createFiscalIntegrityReport,
  createFiscalReports,
  createFuturesDerivatives,
  createFuturesTransactions,
  createInvalidTransactions,
  createSelectableAccounts,
  createSpotTransactions,
  createVaultProviders,
  createWallets,
} from './fixtures/fiscalFixtures'
import {
  createBaselinePrices,
  createGlobalMarketMetrics,
  createMetricsSnapshots,
  type MetricsAllocationBundle,
  type MetricsCurrencySnapshot,
  type MetricsPerformanceBundle,
} from './fixtures/metricsFixtures'
import {
  createPortfolioSnapshots,
  createTokenHistories,
} from './fixtures/portfolioFixtures'

const INITIAL_REBUILD_AT = '2026-12-08T10:00:00.000Z'
const INITIAL_FX_DATE = '2026-12-08'
const INITIAL_CONFIGURED_SERVICES: readonly string[] = [
  'kraken',
  'binance',
  'coingecko',
  'openai',
  'anthropic',
]
const INITIAL_ENABLED_SERVICES: readonly string[] = [
  'kraken',
  'binance',
  'coingecko',
  'openai',
  'anthropic',
]

interface ExchangeRateRecord {
  value: string
  date: string
}

const INITIAL_EXCHANGE_RATES: Record<string, ExchangeRateRecord> = {
  usd_eur: { value: '0.92', date: INITIAL_FX_DATE },
  eur_usd: { value: '1.087', date: INITIAL_FX_DATE },
  eur_eur: { value: '1.00', date: INITIAL_FX_DATE },
  usd_usd: { value: '1.00', date: INITIAL_FX_DATE },
}

/**
 * Deep-clones values containing `Money` or `Date` instances while preserving their prototypes
 * (`structuredClone` strips `Money` class methods because `Money` wraps a `Decimal` instance).
 */
function deepCloneDomain<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (value instanceof Money) {
    return new Money(value.toString()) as unknown as T
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepCloneDomain(item)) as unknown as T
  }
  const source = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(source)) {
    out[key] = deepCloneDomain(source[key])
  }
  return out as T
}

function createMaterializationSummary(pendingReview: number): MaterializationSummaryEntity {
  return {
    taxLots: { inserted: 0, updated: 1, retired: 0, reactivated: 0 },
    lotHistoryEvents: { inserted: 0, updated: 1, retired: 0, reactivated: 0 },
    custodyEntries: { inserted: 0, updated: 1, retired: 0, reactivated: 0 },
    flagged: pendingReview,
    pendingReview,
  }
}

export class DemoSessionState {
  public language: DemoLocale
  public baseCurrency: FiatCurrency
  public activeMarketProvider: string | null
  public vaultUnlocked: boolean
  public vaultProviders: VaultProvider[]
  public configuredServices: string[]
  public enabledServices: string[]
  public portfolioSnapshots: Record<FiatCurrency, PortfolioSummaryEntity>
  public tokenHistories: Record<string, TokenHistoryEntity>
  public metricsSnapshots: Record<FiatCurrency, MetricsCurrencySnapshot>
  public globalMarketMetrics: GlobalMarketMetrics
  public baselinePrices: AssetPrice[]
  public spotTransactions: TaxTransactionEntity[]
  public futuresTransactions: TaxTransactionEntity[]
  public futuresDerivatives: TaxDerivativeEntity[]
  public invalidTransactions: TaxTransactionEntity[]
  public fiscalReports: Record<FiatCurrency, Record<number, TaxReportEntity>>
  public fiscalIntegrity: FiscalIntegrityReportEntity
  public wallets: LogicalWalletEntity[]
  public selectableAccounts: SelectableAccountEntity[]
  public advisorConfig: AdvisorConfig
  public executionProfiles: ExecutionProfiles
  public advisorMonthlyUsage: AdvisorMonthlyUsageRow[]
  public exchangeRates: Record<string, ExchangeRateRecord>
  public lastRebuildAt: string

  private baselineSpotByHash: Map<string, TaxTransactionEntity>
  private transferDestinationOverrides: Map<string, TransferDestinationInput>

  constructor() {
    this.language = 'en'
    this.baseCurrency = 'EUR'
    this.activeMarketProvider = 'coingecko'
    this.vaultUnlocked = false
    this.vaultProviders = []
    this.configuredServices = []
    this.enabledServices = []
    this.portfolioSnapshots = {} as Record<FiatCurrency, PortfolioSummaryEntity>
    this.tokenHistories = {}
    this.metricsSnapshots = {} as Record<FiatCurrency, MetricsCurrencySnapshot>
    this.globalMarketMetrics = {} as GlobalMarketMetrics
    this.baselinePrices = []
    this.spotTransactions = []
    this.futuresTransactions = []
    this.futuresDerivatives = []
    this.invalidTransactions = []
    this.fiscalReports = {} as Record<FiatCurrency, Record<number, TaxReportEntity>>
    this.fiscalIntegrity = {
      groups: [],
      totalDefects: 0,
      pendingReview: 0,
      needsRecalculation: false,
    }
    this.wallets = []
    this.selectableAccounts = []
    this.advisorConfig = { chain: [], providers: [] }
    this.executionProfiles = createInitialExecutionProfiles()
    this.advisorMonthlyUsage = []
    this.exchangeRates = {}
    this.lastRebuildAt = INITIAL_REBUILD_AT
    this.baselineSpotByHash = new Map()
    this.transferDestinationOverrides = new Map()

    this.reset()
  }

  public reset(): void {
    this.language = 'en'
    this.baseCurrency = 'EUR'
    this.activeMarketProvider = 'coingecko'
    this.vaultUnlocked = false
    this.vaultProviders = structuredClone(createVaultProviders())
    this.configuredServices = structuredClone([...INITIAL_CONFIGURED_SERVICES])
    this.enabledServices = structuredClone([...INITIAL_ENABLED_SERVICES])
    this.portfolioSnapshots = structuredClone(createPortfolioSnapshots())
    this.tokenHistories = deepCloneDomain(createTokenHistories())
    this.metricsSnapshots = structuredClone(createMetricsSnapshots())
    this.globalMarketMetrics = structuredClone(createGlobalMarketMetrics())
    this.baselinePrices = structuredClone(createBaselinePrices())
    this.spotTransactions = deepCloneDomain(createSpotTransactions())
    this.futuresTransactions = deepCloneDomain(createFuturesTransactions())
    this.futuresDerivatives = deepCloneDomain(createFuturesDerivatives())
    this.invalidTransactions = deepCloneDomain(createInvalidTransactions())
    this.fiscalReports = deepCloneDomain(createFiscalReports())
    this.fiscalIntegrity = structuredClone(createFiscalIntegrityReport())
    this.wallets = structuredClone(createWallets())
    this.selectableAccounts = structuredClone(createSelectableAccounts())
    this.advisorConfig = structuredClone(
      createInitialAdvisorConfig(this.vaultUnlocked, this.configuredServices),
    )
    this.executionProfiles = structuredClone(createInitialExecutionProfiles())
    this.advisorMonthlyUsage = structuredClone(createInitialAdvisorMonthlyUsage())
    this.exchangeRates = structuredClone(INITIAL_EXCHANGE_RATES)
    this.lastRebuildAt = INITIAL_REBUILD_AT
    this.baselineSpotByHash = new Map(
      this.spotTransactions
        .filter((tx): tx is TaxTransactionEntity & { idHash: string } => typeof tx.idHash === 'string')
        .map((tx) => [tx.idHash, deepCloneDomain(tx)]),
    )
    this.transferDestinationOverrides = new Map()
  }

  public resolveCurrency(currency?: string): FiatCurrency {
    const normalized = (currency ?? this.baseCurrency).toUpperCase()
    return normalized === 'USD' ? 'USD' : 'EUR'
  }

  public markRebuilt(timestamp?: string): void {
    this.lastRebuildAt = timestamp ?? new Date().toISOString()
    this.fiscalIntegrity.needsRecalculation = false
  }

  // -------------------------------------------------------------------------
  // Portfolio & Token History Helpers
  // -------------------------------------------------------------------------

  public getPortfolioSummary(currency?: string): PortfolioSummaryEntity {
    const target = this.resolveCurrency(currency)
    return structuredClone(this.portfolioSnapshots[target])
  }

  public getTokenDetails(symbol: string, currency?: string): CryptoAssetEntity {
    const target = this.resolveCurrency(currency)
    const normalizedSymbol = symbol.trim().toUpperCase()
    const match = this.portfolioSnapshots[target].holdings.find(
      (h) => h.symbol.toUpperCase() === normalizedSymbol,
    )
    if (match) {
      const { costBasis: _ignored, ...asset } = structuredClone(match)
      void _ignored
      return asset
    }
    return {
      id: `asset-${normalizedSymbol.toLowerCase() || 'unknown'}-demo` as AssetId,
      symbol: normalizedSymbol || 'UNKNOWN',
      amount: 0,
      avgPriceFiat: 0,
      currentValueFiat: 0,
      costBasisFiat: 0,
      unrealizedPnlFiat: 0,
      pnlFiat: 0,
      currency: target,
      change24h: 0,
      portfolioLocations: [],
      basisTrust: { kind: 'TRUSTED' },
    }
  }

  public getTokenHistory(symbol: string): TokenHistoryEntity {
    const normalizedSymbol = symbol.trim().toUpperCase()
    const found = this.tokenHistories[normalizedSymbol]
    if (!found) {
      return { lots: [], history: {}, relocations: {} }
    }
    return deepCloneDomain(found)
  }

  // -------------------------------------------------------------------------
  // Metrics & Market Data Helpers
  // -------------------------------------------------------------------------

  public getMetricsKpis(currency?: string): CryptoKpis {
    const target = this.resolveCurrency(currency)
    return structuredClone(this.metricsSnapshots[target].kpis)
  }

  public getPerformanceHistory(range: TimeRange, currency?: string): MetricsPerformanceBundle {
    const target = this.resolveCurrency(currency)
    const byRange = this.metricsSnapshots[target].performanceByRange
    return structuredClone(byRange[range] ?? byRange['1M'])
  }

  public getAssetAllocation(currency?: string): MetricsAllocationBundle {
    const target = this.resolveCurrency(currency)
    return structuredClone(this.metricsSnapshots[target].allocation)
  }

  public getVolatilityHeatmap(year: number, currency?: string): VolatilityHeatmapEntity {
    const target = this.resolveCurrency(currency)
    const byYear = this.metricsSnapshots[target].heatmapByYear
    return structuredClone(byYear[year] ?? byYear[2026])
  }

  public getRiskMetrics(currency?: string): RiskMetrics {
    const target = this.resolveCurrency(currency)
    return structuredClone(this.metricsSnapshots[target].riskMetrics)
  }

  public getDrawdownCurve(range: TimeRange, currency?: string): DrawdownPoint[] {
    const target = this.resolveCurrency(currency)
    const byRange = this.metricsSnapshots[target].drawdownByRange
    return structuredClone(byRange[range] ?? byRange['1M'])
  }

  public getGlobalMarketMetrics(): GlobalMarketMetrics {
    return structuredClone(this.globalMarketMetrics)
  }

  public getBaselinePrices(): AssetPrice[] {
    return structuredClone(this.baselinePrices)
  }

  // -------------------------------------------------------------------------
  // Wallet Helpers
  // -------------------------------------------------------------------------

  public getWallets(): LogicalWalletEntity[] {
    return structuredClone(this.wallets)
  }

  public addWallet(wallet: LogicalWalletEntity): LogicalWalletEntity[] {
    this.wallets.push(structuredClone(wallet))
    return this.getWallets()
  }

  // -------------------------------------------------------------------------
  // Fiscal / Tax Helpers
  // -------------------------------------------------------------------------

  public getSpotTransactions(): TaxTransactionEntity[] {
    return deepCloneDomain(this.spotTransactions)
  }

  public getFuturesTransactions(): TaxTransactionEntity[] {
    return deepCloneDomain(this.futuresTransactions)
  }

  public getFuturesDerivatives(): TaxDerivativeEntity[] {
    return deepCloneDomain(this.futuresDerivatives)
  }

  public getInvalidTransactions(): TaxTransactionEntity[] {
    return deepCloneDomain(this.invalidTransactions)
  }

  public getAvailableTaxYears(): number[] {
    const years = new Set<number>(Object.keys(this.fiscalReports.EUR).map(Number))
    for (const tx of this.spotTransactions) {
      years.add(tx.timestamp.getUTCFullYear())
    }
    return [...years].sort((a, b) => b - a)
  }

  public getTaxReport(year: number, method: string, currency?: string): TaxReportEntity {
    const target = this.resolveCurrency(currency)
    const byYear = this.fiscalReports[target]
    const existing = byYear[year]
    if (existing) {
      const cloned = deepCloneDomain(existing)
      cloned.method = method
      return cloned
    }
    return {
      year,
      method,
      currency: target,
      conversion: target === 'EUR' ? { kind: 'NATIVE' } : { kind: 'CONVERTED' },
      unconvertibleEvents: [],
      summary: {
        capitalGains: '0.00',
        capitalLosses: '0.00',
        savingsBaseYields: '0.00',
        generalBaseAirdrops: '0.00',
        netPatrimonialResult: '0.00',
        estimatedIrpf: '0.00',
      },
      auditTrail: [],
      excludedFlaggedEvents: 0,
      excludedUnresolvedIncomeCount: 0,
    }
  }

  public getFiscalIntegrity(accountId?: string): FiscalIntegrityReportEntity {
    const cloned = structuredClone(this.fiscalIntegrity)
    if (!accountId) return cloned

    const filteredGroups = cloned.groups
      .map((group) => {
        const rows = group.rows.filter((r) => r.accountId === accountId)
        const pending = rows.filter((r) => r.pendingReview).length
        return {
          ...group,
          count: rows.length,
          pendingReview: pending,
          rows,
        }
      })
      .filter((group) => group.count > 0)

    return {
      groups: filteredGroups,
      totalDefects: filteredGroups.reduce((sum, g) => sum + g.count, 0),
      pendingReview: filteredGroups.reduce((sum, g) => sum + g.pendingReview, 0),
      needsRecalculation: cloned.needsRecalculation,
    }
  }

  public validateTransaction(payload: Partial<TaxTransactionEntity>): void {
    const matchId = payload.id
    const matchHash = payload.idHash

    if (matchId || matchHash) {
      this.invalidTransactions = this.invalidTransactions.filter(
        (tx) =>
          (matchId ? tx.id !== matchId : true) &&
          (matchHash ? tx.idHash !== matchHash : true),
      )

      const spot = this.spotTransactions.find(
        (tx) =>
          (matchId !== undefined && tx.id === matchId) ||
          (matchHash !== undefined && tx.idHash === matchHash),
      )
      if (spot) {
        if (payload.priceEur !== undefined) {
          spot.priceEur = payload.priceEur ? new Money(payload.priceEur.toString()) : null
        }
        if (payload.totalEur !== undefined) {
          spot.totalEur = payload.totalEur ? new Money(payload.totalEur.toString()) : null
        }
        if (payload.type !== undefined) {
          spot.type = payload.type
        }
      }

      if (matchHash) {
        this.resolveIntegrityDefectByTxId(matchHash)
      }
    }
  }

  public appendSpotTransactions(rows: TaxTransactionEntity[]): void {
    for (const row of rows) {
      this.spotTransactions.push(deepCloneDomain(row))
    }
  }

  public appendFuturesTransactions(
    txs: TaxTransactionEntity[],
    derivatives: TaxDerivativeEntity[],
  ): void {
    for (const tx of txs) {
      this.futuresTransactions.push(deepCloneDomain(tx))
    }
    for (const derivative of derivatives) {
      this.futuresDerivatives.push(deepCloneDomain(derivative))
    }
  }

  public clearTransactions(market: 'spot' | 'futures'): void {
    if (market === 'spot') {
      this.spotTransactions = []
      this.invalidTransactions = []
    } else {
      this.futuresTransactions = []
      this.futuresDerivatives = []
    }
  }

  public setTransferDestinations(overrides: TransferDestinationInput[]): OverrideOutcomeEntity {
    for (const override of overrides) {
      this.transferDestinationOverrides.set(override.idHash, structuredClone(override))
      this.resolveIntegrityDefectByTxId(override.idHash)
    }
    this.markRebuilt()
    return {
      applied: overrides.length,
      materialization: createMaterializationSummary(this.fiscalIntegrity.pendingReview),
      pendingReview: this.fiscalIntegrity.pendingReview,
    }
  }

  public removeTransferDestinations(idHashes: TransactionIdHash[]): OverrideOutcomeEntity {
    let removed = 0
    for (const idHash of idHashes) {
      if (this.transferDestinationOverrides.delete(idHash)) {
        removed += 1
      }
    }
    if (removed > 0) {
      this.fiscalIntegrity = structuredClone(createFiscalIntegrityReport())
      this.markRebuilt()
    }
    return {
      applied: removed,
      materialization: createMaterializationSummary(this.fiscalIntegrity.pendingReview),
      pendingReview: this.fiscalIntegrity.pendingReview,
    }
  }

  public setSpotTransactionOverride(
    idHash: TransactionIdHash,
    payload: SpotTransactionEditInput,
  ): SpotOverrideOutcomeEntity {
    const baseline = this.baselineSpotByHash.get(idHash)
    const idx = this.spotTransactions.findIndex((tx) => tx.idHash === idHash)
    const editedFields: string[] = []

    if (idx !== -1) {
      const updated = baseline ? deepCloneDomain(baseline) : deepCloneDomain(this.spotTransactions[idx])

      if (payload.amount_in.kind === 'SET') {
        updated.amountIn = new Money(payload.amount_in.value)
        updated.amount = new Money(payload.amount_in.value)
        editedFields.push('amount_in')
      }
      if (payload.amount_out.kind === 'SET') {
        updated.amountOut = new Money(payload.amount_out.value)
        if (payload.amount_in.kind === 'UNCHANGED') {
          updated.amount = new Money(payload.amount_out.value)
        }
        editedFields.push('amount_out')
      }
      if (payload.price_fiat.kind === 'SET') {
        updated.priceEur = new Money(payload.price_fiat.value)
        updated.fiatCurrency = payload.price_fiat.fiatCurrency
        if (payload.total_fiat.kind === 'UNCHANGED' && updated.amount !== null) {
          updated.totalEur = updated.amount.mul(updated.priceEur)
        }
        editedFields.push('price_fiat')
        this.resolveIntegrityDefectByTxId(idHash)
        this.invalidTransactions = this.invalidTransactions.filter((tx) => tx.idHash !== idHash)
      }
      if (payload.total_fiat.kind === 'SET') {
        updated.totalEur =
          payload.total_fiat.value === null ? null : new Money(payload.total_fiat.value)
        editedFields.push('total_fiat')
      }
      if (payload.fee.kind === 'NONE') {
        updated.feeEur = null
        editedFields.push('fee')
      } else if (payload.fee.kind === 'CHARGED') {
        updated.feeEur = new Money(payload.fee.amount)
        editedFields.push('fee')
      }
      if (payload.timestamp.kind === 'SET') {
        updated.timestamp = new Date(payload.timestamp.value)
        editedFields.push('timestamp')
      }
      if (payload.tx_type.kind === 'SET') {
        updated.type = payload.tx_type.value as TaxTransactionType
        editedFields.push('tx_type')
      }

      updated.override =
        editedFields.length > 0 ? { kind: 'ACTIVE', editedFields } : { kind: 'NONE' }
      this.spotTransactions[idx] = updated
    }

    this.markRebuilt()
    return {
      applied: idx !== -1 ? 1 : 0,
      materialization: createMaterializationSummary(this.fiscalIntegrity.pendingReview),
      pendingReview: this.fiscalIntegrity.pendingReview,
      balanceCheck: { kind: 'CLEAN' },
    }
  }

  public removeSpotTransactionOverride(idHash: TransactionIdHash): SpotOverrideOutcomeEntity {
    const baseline = this.baselineSpotByHash.get(idHash)
    const idx = this.spotTransactions.findIndex((tx) => tx.idHash === idHash)
    if (idx !== -1 && baseline) {
      this.spotTransactions[idx] = deepCloneDomain(baseline)
    }
    this.markRebuilt()
    return {
      applied: idx !== -1 ? 1 : 0,
      materialization: createMaterializationSummary(this.fiscalIntegrity.pendingReview),
      pendingReview: this.fiscalIntegrity.pendingReview,
      balanceCheck: { kind: 'CLEAN' },
    }
  }

  // -------------------------------------------------------------------------
  // Settings Helpers
  // -------------------------------------------------------------------------

  public setLanguage(language: string): void {
    this.language = language.toLowerCase().startsWith('es') ? 'es' : 'en'
  }

  public setBaseCurrency(currency: FiatCurrency): void {
    this.baseCurrency = currency === 'USD' ? 'USD' : 'EUR'
  }

  public setActiveMarketProvider(providerId: string): void {
    this.activeMarketProvider = providerId
  }

  public getExchangeRate(
    from: FiatCurrency,
    to: FiatCurrency,
  ): { rate: string | null; date: string | null } {
    const key = `${from}_${to}`.toLowerCase()
    const record = this.exchangeRates[key]
    if (!record) return { rate: null, date: null }
    return { rate: record.value, date: record.date }
  }

  public setExchangeRate(from: FiatCurrency, to: FiatCurrency, value: string): void {
    const key = `${from}_${to}`.toLowerCase()
    this.exchangeRates[key] = {
      value,
      date: new Date().toISOString().slice(0, 10),
    }
  }

  public getSelectableAccounts(): SelectableAccountEntity[] {
    return structuredClone(this.selectableAccounts)
  }

  public setSupportedAccounts(accounts: { value: string; label: string }[]): void {
    const existingById = new Map(this.selectableAccounts.map((acc) => [acc.id, acc]))
    this.selectableAccounts = accounts.map((acc) => {
      const existing = existingById.get(acc.value)
      return {
        id: acc.value,
        name: acc.label,
        type: existing?.type ?? 'exchange',
        parentAccountId: existing?.parentAccountId ?? null,
      }
    })
  }

  // -------------------------------------------------------------------------
  // Vault Helpers
  // -------------------------------------------------------------------------

  public getVaultStatus(): VaultStatusResponse {
    return {
      isUnlocked: this.vaultUnlocked,
      configuredServices: structuredClone(this.configuredServices),
      enabledServices: structuredClone(this.enabledServices),
      rememberOnDevice: {
        kind: 'unavailable',
        reason: 'demo_mode',
      },
    }
  }

  public getVaultProviders(): VaultProvider[] {
    return structuredClone(this.vaultProviders)
  }

  public unlockVault(): void {
    this.vaultUnlocked = true
    this.syncAdvisorProviderStates()
  }

  public lockVault(): void {
    this.vaultUnlocked = false
    this.syncAdvisorProviderStates()
  }

  public saveVaultService(service: string): void {
    if (!this.configuredServices.includes(service)) {
      this.configuredServices.push(service)
    }
    if (!this.enabledServices.includes(service)) {
      this.enabledServices.push(service)
    }
    this.syncAdvisorProviderStates()
  }

  public toggleVaultService(service: string, enabled: boolean): boolean {
    if (enabled) {
      if (!this.enabledServices.includes(service)) {
        this.enabledServices.push(service)
      }
    } else {
      this.enabledServices = this.enabledServices.filter((s) => s !== service)
    }
    return enabled
  }

  // -------------------------------------------------------------------------
  // Advisor Helpers
  // -------------------------------------------------------------------------

  public getAdvisorConfig(): AdvisorConfig {
    return structuredClone(this.advisorConfig)
  }

  public setAdvisorModelChain(chain: ModelChain): void {
    this.advisorConfig = {
      ...this.advisorConfig,
      chain: structuredClone(chain),
    }
  }

  public getExecutionProfiles(): ExecutionProfiles {
    return structuredClone(this.executionProfiles)
  }

  public setExecutionProfiles(profiles: ExecutionProfiles): ExecutionProfiles {
    this.executionProfiles = structuredClone(profiles)
    return this.getExecutionProfiles()
  }

  public getAdvisorMonthlyUsage(): AdvisorMonthlyUsage {
    return {
      months: structuredClone(this.advisorMonthlyUsage),
    }
  }

  public recordAdvisorRunUsage(
    providerId: AiProviderId | null,
    inputTokens: number,
    outputTokens: number,
    month: string = new Date().toISOString().slice(0, 7),
  ): void {
    const existing = this.advisorMonthlyUsage.find(
      (row) => row.month === month && row.providerId === providerId,
    )
    if (existing) {
      existing.runCount += 1
      existing.inputTokens += inputTokens
      existing.outputTokens += outputTokens
      return
    }
    this.advisorMonthlyUsage.push({
      month,
      providerId,
      runCount: 1,
      inputTokens,
      outputTokens,
    })
    this.advisorMonthlyUsage.sort((a, b) => {
      if (a.month !== b.month) return a.month < b.month ? 1 : -1
      if (a.providerId === b.providerId) return 0
      if (a.providerId === null) return 1
      if (b.providerId === null) return -1
      return a.providerId < b.providerId ? -1 : 1
    })
  }

  public purgeAdvisorRuns(): AdvisorAuditPurgeResponse {
    const deletedCount = this.advisorMonthlyUsage.reduce((sum, row) => sum + row.runCount, 0)
    this.advisorMonthlyUsage = []
    return { deletedCount }
  }

  // -------------------------------------------------------------------------
  // Internal Helpers
  // -------------------------------------------------------------------------

  private syncAdvisorProviderStates(): void {
    const refreshed = createInitialAdvisorConfig(this.vaultUnlocked, this.configuredServices)
    this.advisorConfig = {
      chain: structuredClone(this.advisorConfig.chain),
      providers: refreshed.providers,
    }
  }

  private resolveIntegrityDefectByTxId(txId: string): void {
    const nextGroups = this.fiscalIntegrity.groups
      .map((group) => {
        const rows = group.rows.filter((row) => row.txId !== txId)
        const pending = rows.filter((row) => row.pendingReview).length
        return {
          ...group,
          count: rows.length,
          pendingReview: pending,
          rows,
        }
      })
      .filter((group) => group.count > 0)

    this.fiscalIntegrity = {
      groups: nextGroups,
      totalDefects: nextGroups.reduce((sum, g) => sum + g.count, 0),
      pendingReview: nextGroups.reduce((sum, g) => sum + g.pendingReview, 0),
      needsRecalculation: false,
    }
  }
}
