/**
 * Portfolio Domain Entities — Pure domain models for portfolio data.
 *
 * These entities represent the internal domain contracts. They use camelCase
 * field names and native JS types (number, Date) — no raw API strings.
 * No component or Pinia store should ever depend on API response shapes directly.
 *
 * @see openspec/specs/hexagonal-architecture/spec.md
 * @see openspec/specs/fiscal-domain/spec.md
 */

import type { ConvertedAmount, HoldingBasisTrust } from '@criptofolio/shared-types'
import type { AssetId } from './BrandedTypes'
import type { LotRelocationEntity, TaxLotEntity, TaxLotHistoryEvent } from './FiscalEntities'

// ---------------------------------------------------------------------------
// CryptoAssetEntity — single holding in the portfolio (Level 1)
// ---------------------------------------------------------------------------

export interface CryptoAssetEntity {
  /** Branded nominal ID — prevents confusion with other string IDs */
  id: AssetId
  /** Ticker symbol, e.g. "BTC", "ETH" */
  symbol: string
  /** Total quantity held across all wallets */
  amount: number
  /** Quantity held in trustworthy open lots (optional, populated by summary endpoint) */
  trustedAmount?: number
  /** Market value of trustworthy open lots in fiat (`null` when UNTRUSTED) */
  trustedValueFiat?: number | null
  /** Weighted average acquisition price in fiat across trustworthy open lots (`null` when UNTRUSTED) */
  avgPriceFiat: number | null
  /** Current market value in fiat across all open lots */
  currentValueFiat: number
  /** Total acquisition cost in fiat across trustworthy open lots (`null` when UNTRUSTED) */
  costBasisFiat: number | null
  /** Unrealized profit/loss in fiat across matched trustworthy open lots (`null` when UNTRUSTED) */
  unrealizedPnlFiat: number | null
  /** Combined PnL (unrealized) in fiat — UI-facing alias (`null` when UNTRUSTED) */
  pnlFiat: number | null
  /** ISO 4217 currency code (e.g. 'USD', 'EUR') */
  currency: string
  /** Percentage change in value over the last 24 hours */
  change24h?: number
  /** List of wallets/exchanges where the asset is held */
  portfolioLocations: string[]
  /** Per-holding cost-basis trustworthiness state across open lots */
  basisTrust: HoldingBasisTrust
}

/**
 * A holding as the portfolio summary returns it — an asset plus the outcome of expressing its cost
 * basis in the display currency (`null` when `basisTrust.kind === 'UNTRUSTED'`). Separate from
 * `CryptoAssetEntity` because only the summary read resolves a display currency; a single-asset
 * read has none to report.
 */
export interface HoldingEntity extends CryptoAssetEntity {
  costBasis: ConvertedAmount | null
}

// ---------------------------------------------------------------------------
// PortfolioMetricsEntity — aggregate financial metrics
// ---------------------------------------------------------------------------

export interface PortfolioMetricsEntity {
  /** Total portfolio value at current market prices in fiat across all open lots */
  totalEquityFiat: number
  /** Sum of acquisition costs in fiat across trustworthy open lots (`null` when all open lots are untrusted) */
  totalCostBasisFiat: number | null
  /** Sum of all realized gains/losses in fiat */
  totalRealizedPnlFiat: number
  /** Sum of matched open unrealized gains/losses in fiat (`null` when all open lots are untrusted) */
  totalUnrealizedPnlFiat: number | null
  /** Total PnL (realized + unrealized) in fiat (`null` when unrealized PnL is withheld) */
  totalPnlFiat: number | null
  /** ISO 4217 currency code (e.g. 'USD', 'EUR') */
  currency: string
  /** ROI percentage based on matched trustworthy cost basis (`null` when withheld) */
  roiPercentage: number | null
  /** Indicates if unrealized PnL is known and non-negative */
  isBullish: boolean
  /** Indicates if realized PnL is positive or neutral */
  realizedIsPositive: boolean
  /** A figure feeding these totals could not be expressed in the display currency. */
  ratesIncomplete: boolean
  /** An asset holds a balance no price series ever valued, so its worth is absent from these totals. */
  pricesIncomplete: boolean
  /** Number of open lots excluded from cost basis and unrealized PnL due to untrustworthy flags. */
  excludedFlaggedLots: number
}

// ---------------------------------------------------------------------------
// PortfolioSummaryEntity — root-level response from the portfolio port
// ---------------------------------------------------------------------------

export interface PortfolioSummaryEntity {
  metrics: PortfolioMetricsEntity
  holdings: HoldingEntity[]
}

// ---------------------------------------------------------------------------
// IngestionStatusEntity — background ingestion progress feedback
// ---------------------------------------------------------------------------

export type IngestionStatus = 'idle' | 'processing' | 'success' | 'error'

export interface IngestionStatusEntity {
  status: IngestionStatus
  progress: number
  message: string
  processedCount: number
  totalCount: number
}

// ---------------------------------------------------------------------------
// TokenHistoryEntity — lot hierarchy data for a single asset (3-level view)
// ---------------------------------------------------------------------------

export interface TokenHistoryEntity {
  /** FIFO tax lots for this asset, ordered by acquisition date */
  lots: TaxLotEntity[]
  /**
   * Lot history events keyed by lot ID.
   * Each key is a LotId string, value is the ordered list of disposal events.
   */
  history: Record<string, TaxLotHistoryEvent[]>
  /**
   * Custody relocations keyed by lot ID — the second half of Level 3.
   *
   * A separate map rather than entries inside `history`, because a relocation is not a disposal
   * event and the view has to tell them apart.
   */
  relocations: Record<string, LotRelocationEntity[]>
}

// ---------------------------------------------------------------------------
// WalletEntities — logical wallets and their chain addresses
// ---------------------------------------------------------------------------

export type WalletType = 'COLD_WALLET' | 'HOT_WALLET'

export interface ChainAddressEntity {
  blockchain: string
  address: string
}

export interface LogicalWalletEntity {
  name: string
  type: WalletType
  chainAddresses: ChainAddressEntity[]
}
