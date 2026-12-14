import { describe, it, expect } from 'vitest'
import { Money } from '@criptofolio/core-domain'
import { ADVISOR_TOOL_NAMES, type AdvisorToolName } from '@criptofolio/shared-types'
import type { TimeRange } from '@/core/domain/ports/ICryptoMetricsPort'
import type { AccountId, TransactionIdHash } from '@/core/domain/models/BrandedTypes'
import { DemoSessionState } from '../DemoSessionState'
import { matchAdvisorScript, DEMO_ADVISOR_SCRIPTS } from '../fixtures/advisorFixtures'

const ALL_RANGES: readonly TimeRange[] = ['1D', '1W', '1M', '1Y', '5Y', 'ALL']
const SUPPORTED_HEATMAP_YEARS = [2024, 2025, 2026] as const
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u

describe('DemoSessionState & synthetic fixtures (Phase 2)', () => {
  describe('initial defaults and determinism', () => {
    it('initializes with deterministic default session settings', () => {
      const stateA = new DemoSessionState()
      const stateB = new DemoSessionState()

      expect(stateA.language).toBe('en')
      expect(stateA.baseCurrency).toBe('EUR')
      expect(stateA.activeMarketProvider).toBe('coingecko')
      expect(stateA.vaultUnlocked).toBe(false)
      expect(stateA.lastRebuildAt).toBeTruthy()

      expect(stateA.getPortfolioSummary('EUR')).toEqual(stateB.getPortfolioSummary('EUR'))
      expect(stateA.getPortfolioSummary('USD')).toEqual(stateB.getPortfolioSummary('USD'))
      expect(stateA.getMetricsKpis('EUR')).toEqual(stateB.getMetricsKpis('EUR'))
      expect(stateA.getMetricsKpis('USD')).toEqual(stateB.getMetricsKpis('USD'))
      expect(stateA.getGlobalMarketMetrics()).toEqual(stateB.getGlobalMarketMetrics())
    })
  })

  describe('pre-computed EUR and USD snapshots', () => {
    it('provides coherent multi-asset EUR and USD portfolio snapshots with 5-6 assets', () => {
      const state = new DemoSessionState()
      const eur = state.getPortfolioSummary('EUR')
      const usd = state.getPortfolioSummary('USD')

      expect(eur.metrics.currency).toBe('EUR')
      expect(usd.metrics.currency).toBe('USD')
      expect(eur.holdings.length).toBeGreaterThanOrEqual(5)
      expect(eur.holdings.length).toBeLessThanOrEqual(6)
      expect(usd.holdings.length).toBe(eur.holdings.length)

      expect(eur.metrics.totalEquityFiat).toBeGreaterThan(0)
      expect(usd.metrics.totalEquityFiat).toBeGreaterThan(eur.metrics.totalEquityFiat)

      const eurHoldingsSum = eur.holdings.reduce((sum, h) => sum + h.currentValueFiat, 0)
      const usdHoldingsSum = usd.holdings.reduce((sum, h) => sum + h.currentValueFiat, 0)
      expect(eurHoldingsSum).toBeCloseTo(eur.metrics.totalEquityFiat, 2)
      expect(usdHoldingsSum).toBeCloseTo(usd.metrics.totalEquityFiat, 2)

      for (const holding of eur.holdings) {
        expect(holding.currency).toBe('EUR')
        expect(holding.costBasis?.kind).toBe('NATIVE')
      }
      for (const holding of usd.holdings) {
        expect(holding.currency).toBe('USD')
        expect(holding.costBasis?.kind).toBe('CONVERTED')
      }

      expect(eur.metrics.excludedFlaggedLots).toBe(1)
      expect(usd.metrics.excludedFlaggedLots).toBe(1)
      const hbarEur = eur.holdings.find((h) => h.symbol === 'HBAR')
      expect(hbarEur?.basisTrust).toEqual({
        kind: 'PARTIAL',
        excludedLotCount: 1,
        flags: ['MISSING_PRICE'],
      })
    })

    it('provides 3-level FIFO lot hierarchy with genuine Money and Date instances', () => {
      const state = new DemoSessionState()
      const btcHistory = state.getTokenHistory('BTC')
      const ethHistory = state.getTokenHistory('ETH')

      expect(btcHistory.lots.length).toBeGreaterThanOrEqual(2)
      expect(Object.keys(btcHistory.history).length).toBeGreaterThanOrEqual(1)
      expect(Object.keys(btcHistory.relocations).length).toBeGreaterThanOrEqual(1)
      expect(ethHistory.lots.length).toBeGreaterThanOrEqual(2)

      for (const lot of btcHistory.lots) {
        expect(lot.date).toBeInstanceOf(Date)
        expect(lot.originalQty).toBeInstanceOf(Money)
        expect(lot.remainingQty).toBeInstanceOf(Money)
        expect(lot.unitCost).toBeInstanceOf(Money)
        expect(lot.totalCost).toBeInstanceOf(Money)
        if (lot.status !== 'CLOSED') {
          expect(lot.currentLocations.length).toBeGreaterThan(0)
        }
      }

      const allLocations = btcHistory.lots.flatMap((lot) => lot.currentLocations)
      expect(allLocations.length).toBeGreaterThan(0)
      for (const loc of allLocations) {
        expect(loc.qty).toBeInstanceOf(Money)
      }

      const historyGroups = Object.values(btcHistory.history)
      expect(historyGroups.length).toBeGreaterThan(0)
      for (const events of historyGroups) {
        expect(events.length).toBeGreaterThan(0)
        for (const ev of events) {
          expect(ev.disposalDate).toBeInstanceOf(Date)
          expect(ev.amountFromLot).toBeInstanceOf(Money)
          if (ev.saleFeeEur !== null) {
            expect(ev.saleFeeEur).toBeInstanceOf(Money)
          }
        }
      }

      const relocationGroups = Object.values(btcHistory.relocations)
      expect(relocationGroups.length).toBeGreaterThan(0)
      for (const relocs of relocationGroups) {
        expect(relocs.length).toBeGreaterThan(0)
        for (const rel of relocs) {
          expect(rel.occurredAt).toBeInstanceOf(Date)
          expect(rel.qty).toBeInstanceOf(Money)
        }
      }
    })

    it('provides dual EUR/USD metrics across all time ranges and heatmap years 2024-2026', () => {
      const state = new DemoSessionState()

      for (const currency of ['EUR', 'USD'] as const) {
        const kpis = state.getMetricsKpis(currency)
        expect(kpis.currency).toBe(currency)
        expect(kpis.totalEquityFiat).toBeGreaterThan(0)
        expect(kpis.bestAsset).toBeDefined()
        expect(kpis.worstAsset).toBeDefined()

        const allocation = state.getAssetAllocation(currency)
        expect(allocation.items.length).toBe(allocation.totalAssets)
        const pctSum = allocation.items.reduce((acc, item) => acc + item.allocationPercent, 0)
        expect(pctSum).toBeCloseTo(100, 1)

        const risk = state.getRiskMetrics(currency)
        expect(risk.currency).toBe(currency)
        expect(risk.sharpeRatio).toBeGreaterThan(0)

        for (const range of ALL_RANGES) {
          const perf = state.getPerformanceHistory(range, currency)
          expect(perf.history.length).toBeGreaterThanOrEqual(7)
          expect(perf.metrics.returnPercent).not.toBeNull()
          for (const pt of perf.history) {
            expect(pt.timestamp).toBeGreaterThan(1_000_000_000)
            expect(pt.timestamp).toBeLessThan(2_500_000_000)
          }

          const drawdown = state.getDrawdownCurve(range, currency)
          expect(drawdown.length).toBeGreaterThanOrEqual(7)
          for (const pt of drawdown) {
            expect(pt.drawdownPercent).toBeLessThanOrEqual(0)
            expect(pt.timestamp).toBeGreaterThan(1_000_000_000)
            expect(pt.timestamp).toBeLessThan(2_500_000_000)
          }
        }

        for (const year of SUPPORTED_HEATMAP_YEARS) {
          const heatmap = state.getVolatilityHeatmap(year, currency)
          expect(heatmap.grid).toHaveLength(7)
          for (const row of heatmap.grid) {
            expect(row).toHaveLength(15)
          }
          expect(heatmap.stats.totalDays).toBeGreaterThan(0)
        }
      }
    })

    it('provides complete fiscal fixtures with spot, futures, multi-year reports, integrity defects, wallets, and selectable accounts', () => {
      const state = new DemoSessionState()

      const spot = state.getSpotTransactions()
      expect(spot.length).toBeGreaterThanOrEqual(8)
      expect(spot.some((tx) => tx.idHash !== undefined && tx.override?.kind === 'NONE')).toBe(true)
      expect(spot.some((tx) => tx.type === 'TRANSFER_OUT' || tx.type === 'TRANSFER_IN')).toBe(true)
      expect(spot.some((tx) => tx.priceEur === null || tx.totalEur === null)).toBe(true)
      for (const tx of spot) {
        expect(tx.timestamp).toBeInstanceOf(Date)
        if (tx.amount !== null) expect(tx.amount).toBeInstanceOf(Money)
      }

      const derivatives = state.getFuturesDerivatives()
      expect(derivatives.length).toBeGreaterThanOrEqual(3)
      for (const d of derivatives) {
        expect(d.timestamp).toBeInstanceOf(Date)
        if (d.realizedPnl !== null) expect(d.realizedPnl).toBeInstanceOf(Money)
      }

      const years = state.getAvailableTaxYears()
      expect(years).toEqual([2026, 2025, 2024])

      for (const year of [2024, 2025, 2026]) {
        const eurReport = state.getTaxReport(year, 'FIFO', 'EUR')
        const usdReport = state.getTaxReport(year, 'FIFO', 'USD')
        expect(eurReport.year).toBe(year)
        expect(eurReport.currency).toBe('EUR')
        expect(eurReport.conversion.kind).toBe('NATIVE')
        expect(usdReport.currency).toBe('USD')
        expect(usdReport.conversion.kind).toBe('CONVERTED')
        expect(eurReport.auditTrail.length).toBeGreaterThanOrEqual(1)
      }

      const integrity = state.getFiscalIntegrity()
      expect(integrity.totalDefects).toBeGreaterThanOrEqual(1)
      expect(integrity.pendingReview).toBeGreaterThanOrEqual(1)
      expect(integrity.groups.length).toBeGreaterThanOrEqual(1)

      expect(state.getWallets().length).toBeGreaterThanOrEqual(3)
      expect(state.getSelectableAccounts().length).toBeGreaterThanOrEqual(4)
    })
  })

  describe('structuredClone isolation and reset()', () => {
    it('deep-clones returned snapshots so external mutation never corrupts internal state', () => {
      const state = new DemoSessionState()

      const summary = state.getPortfolioSummary('EUR')
      summary.metrics.totalEquityFiat = 999999999
      summary.holdings[0].symbol = 'MUTATED'
      summary.holdings.push({ ...summary.holdings[0] })

      const freshSummary = state.getPortfolioSummary('EUR')
      expect(freshSummary.metrics.totalEquityFiat).not.toBe(999999999)
      expect(freshSummary.holdings[0].symbol).toBe('BTC')
      expect(freshSummary.holdings.length).toBe(summary.holdings.length - 1)

      const spot = state.getSpotTransactions()
      spot[0].symbol = 'CORRUPTED'
      spot[0].timestamp.setFullYear(1999)
      expect(state.getSpotTransactions()[0].symbol).not.toBe('CORRUPTED')
      expect(state.getSpotTransactions()[0].timestamp.getFullYear()).not.toBe(1999)
    })

    it('restores all mutated session state cleanly when reset() is called', () => {
      const state = new DemoSessionState()
      const baselineSpotCount = state.getSpotTransactions().length
      const baselineWalletCount = state.getWallets().length
      const baselineRebuild = state.lastRebuildAt
      const editableTx = state.getSpotTransactions().find((tx) => tx.idHash !== undefined)
      expect(editableTx?.idHash).toBeDefined()

      // Mutate every major slice of session state
      state.setLanguage('es')
      state.setBaseCurrency('USD')
      state.setActiveMarketProvider('kraken')
      state.unlockVault()
      state.saveVaultService('openai')
      state.toggleVaultService('openai', false)
      state.addWallet({
        name: 'Temporary Demo Wallet',
        type: 'HOT_WALLET',
        chainAddresses: [
          { blockchain: 'ethereum', address: '0xfa4ef1c700000000000000000000000000009999' },
        ],
      })
      state.setSpotTransactionOverride(editableTx!.idHash as TransactionIdHash, {
        amount_in: { kind: 'UNCHANGED' },
        amount_out: { kind: 'UNCHANGED' },
        price_fiat: { kind: 'SET', value: '50000', fiatCurrency: 'EUR' },
        total_fiat: { kind: 'UNCHANGED' },
        fee: { kind: 'UNCHANGED' },
        timestamp: { kind: 'UNCHANGED' },
        tx_type: { kind: 'UNCHANGED' },
      })
      state.setTransferDestinations([
        {
          idHash: editableTx!.idHash as TransactionIdHash,
          counterpartyAccountId: state.getSelectableAccounts()[0].id as AccountId,
          note: 'Demo custody link',
        },
      ])
      state.setAdvisorModelChain([{ providerId: 'anthropic', modelId: 'claude-sonnet-4-5' }])
      state.markRebuilt('2026-12-08T12:00:00.000Z')
      state.clearTransactions('spot')

      expect(state.language).toBe('es')
      expect(state.baseCurrency).toBe('USD')
      expect(state.vaultUnlocked).toBe(true)
      expect(state.getSpotTransactions()).toHaveLength(0)
      expect(state.getWallets()).toHaveLength(baselineWalletCount + 1)

      // Reset must restore everything cleanly
      state.reset()

      expect(state.language).toBe('en')
      expect(state.baseCurrency).toBe('EUR')
      expect(state.activeMarketProvider).toBe('coingecko')
      expect(state.vaultUnlocked).toBe(false)
      expect(state.lastRebuildAt).toBe(baselineRebuild)
      expect(state.getSpotTransactions()).toHaveLength(baselineSpotCount)
      expect(state.getWallets()).toHaveLength(baselineWalletCount)
      const restoredTx = state
        .getSpotTransactions()
        .find((tx) => tx.idHash === editableTx!.idHash)
      expect(restoredTx?.override).toEqual({ kind: 'NONE' })
    })
  })

  describe('gitleaks-safe synthetic IDs and zero UI emojis', () => {
    it('uses only .gitleaks.toml allowlisted synthetic prefixes for wallet addresses and tx hashes', () => {
      const state = new DemoSessionState()

      const wallets = state.getWallets()
      expect(wallets.length).toBeGreaterThan(0)
      for (const wallet of wallets) {
        expect(wallet.chainAddresses.length).toBeGreaterThan(0)
        for (const { blockchain, address } of wallet.chainAddresses) {
          const chain = blockchain.toLowerCase()
          if (chain === 'ethereum' || chain === 'polygon' || chain === 'arbitrum') {
            expect(address).toMatch(/^0xfa4ef1c7[0-9a-f]{32}$/i)
          } else if (chain === 'solana') {
            expect(address).toMatch(/^SYNTH[1-9A-HJ-NP-Za-km-z]{27,39}$/)
          } else if (chain === 'cardano') {
            expect(address).toMatch(/^addr1synth[02-9ac-hj-np-z]{45,}$/)
          } else if (chain === 'hedera') {
            expect(address).toMatch(/^0\.0\.99\d{4,}$/)
          }
        }
      }

      const spotTransactions = state.getSpotTransactions()
      expect(spotTransactions.length).toBeGreaterThan(0)
      const hashedSpotTransactions = spotTransactions.filter((tx) => Boolean(tx.idHash))
      expect(hashedSpotTransactions.length).toBeGreaterThan(0)
      for (const tx of hashedSpotTransactions) {
        expect(tx.idHash).toMatch(/^fa4ef1c7[0-9a-f]{56}$/i)
      }
    })

    it('contains zero UI emojis across scripted bilingual advisor responses and valid tool names', () => {
      const validToolSet = new Set<string>(ADVISOR_TOOL_NAMES)

      expect(DEMO_ADVISOR_SCRIPTS.length).toBeGreaterThan(0)
      for (const script of DEMO_ADVISOR_SCRIPTS) {
        expect(script.tools.length).toBeGreaterThan(0)
        for (const tool of script.tools) {
          expect(validToolSet.has(tool)).toBe(true)
        }
        expect(EMOJI_PATTERN.test(script.content.en)).toBe(false)
        expect(EMOJI_PATTERN.test(script.content.es)).toBe(false)
      }

      const riskEn = matchAdvisorScript('Which asset contributes the most to my portfolio risk?', 'en')
      const taxEs = matchAdvisorScript('Qué debería revisar primero en mi informe fiscal?', 'es')
      const fallbackEn = matchAdvisorScript('Tell me something completely general', 'en')

      expect(riskEn.tools.every((t: AdvisorToolName) => validToolSet.has(t))).toBe(true)
      expect(riskEn.markdown.length).toBeGreaterThan(80)
      expect(taxEs.markdown.length).toBeGreaterThan(80)
      expect(fallbackEn.markdown.length).toBeGreaterThan(80)
    })
  })
})
