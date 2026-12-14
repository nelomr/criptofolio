import type { ConvertedAmount, HoldingBasisTrust } from '@criptofolio/shared-types';

export interface HoldingsSnapshot {
  assetId: string;
  symbol: string;
  totalQty: string;
  trustedQty: string;
  trustedValueFiat?: string | null;
  avgUnitCost: string | null;
  totalCostFiat: string | null;
  /**
   * How the trustworthy cost basis reached the requested currency, or why it could not.
   *
   * `null` when `basisTrust.kind === 'UNTRUSTED'` (zero trustworthy open lots exist, so no cost
   * basis can be reported or converted without fabricating a zero).
   */
  costBasis: ConvertedAmount | null;
  basisTrust: HoldingBasisTrust;
  livePrice?: string;
  currentValueFiat?: string;
  unrealizedPnlFiat?: string | null;
  currency: string;
  portfolioLocations?: string[];
}

export interface DerivativesPnl {
  symbol: string;
  contractName: string;
  realizedPnl: string;
  funding: string;
  fees: string;
  netPnl: string;
  currency: string;
}

export interface IPortfolioAnalyticsPort {
  /**
   * Calculates the current holdings snapshot for all assets or a specific account.
   */
  getHoldingsSnapshot(
    accountId?: string,
    targetCurrency?: string,
  ): Promise<HoldingsSnapshot[]>;

  /**
   * Calculates realized PnL, funding, and fees grouped by contract for futures/derivatives.
   */
  getDerivativesPnl(
    accountId?: string,
    targetCurrency?: string,
  ): Promise<DerivativesPnl[]>;
}
