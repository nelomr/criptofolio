import Decimal from 'decimal.js';
import { addRealized, sumValuedHoldings } from '@criptofolio/core-domain';
import {
  isConvertible,
  type ConvertedAmount,
  type HoldingBasisTrust,
} from '@criptofolio/shared-types';
import type {
  IPortfolioAnalyticsPort,
  HoldingsSnapshot,
} from '../../domain/ports/IPortfolioAnalyticsPort.js';
import type { IUserSettingsPort } from '../../domain/ports/IUserSettingsPort.js';
import type { IMetricsPort } from '../../domain/ports/IMetricsPort.js';
import type { FifoChainFreshnessService } from '../services/FifoChainFreshnessService.js';

export interface GetPortfolioSummaryRequest {
  accountId?: string;
  targetCurrency?: string;
  livePrices?: Map<string, string>;
}

export interface PortfolioSummaryMetricsDto {
  /** Some figure feeding these totals could not be expressed in the requested currency. */
  rates_incomplete: boolean;
  /** Some asset holds a balance no price series ever valued, so its worth is absent here. */
  prices_incomplete: boolean;
  excluded_flagged_lots: number;
  total_equity_fiat: string;
  total_cost_basis_fiat: string | null;
  total_realized_pnl_fiat: string;
  total_unrealized_pnl_fiat: string | null;
  total_pnl_fiat: string | null;
  currency: string;
}

export interface PortfolioHoldingDto {
  /** How the trustworthy cost basis reached the requested currency, or `null` when UNTRUSTED. */
  cost_basis: ConvertedAmount | null;
  basis_trust: HoldingBasisTrust;
  id: string;
  symbol: string;
  amount: string;
  trusted_amount: string;
  trusted_value_fiat?: string | null;
  avg_price_fiat: string | null;
  cost_basis_fiat: string | null;
  live_price?: string;
  current_value_fiat?: string;
  unrealized_pnl_fiat?: string | null;
  currency: string;
  portfolio_locations: string[];
}

export interface PortfolioSummaryResponse {
  metrics: PortfolioSummaryMetricsDto;
  holdings: PortfolioHoldingDto[];
}

/**
 * Pure transformation function: calculates live price, current value, trusted value, and matched unrealized PnL.
 */
export function calculateHoldingsSummary(
  holdings: HoldingsSnapshot[],
  livePrices?: Map<string, string>,
): HoldingsSnapshot[] {
  return holdings.map((item) => {
    const livePriceStr = livePrices?.get(item.symbol);
    if (livePriceStr === undefined) {
      return item;
    }

    if (item.basisTrust.kind === 'UNTRUSTED') {
      const totalQty = new Decimal(item.totalQty);
      const livePrice = new Decimal(livePriceStr);
      const currentValue = totalQty.mul(livePrice);
      return {
        ...item,
        livePrice: livePrice.toFixed(2),
        currentValueFiat: currentValue.toFixed(2),
        trustedValueFiat: null,
        avgUnitCost: null,
        totalCostFiat: null,
        costBasis: null,
        unrealizedPnlFiat: null,
      };
    }

    if (item.costBasis === null || !isConvertible(item.costBasis) || item.totalCostFiat === null) {
      return item;
    }

    const totalQty = new Decimal(item.totalQty);
    const trustedQty = new Decimal(item.trustedQty);
    const totalCost = new Decimal(item.totalCostFiat);
    const livePrice = new Decimal(livePriceStr);

    const currentValue = totalQty.mul(livePrice);
    const trustedValue = trustedQty.mul(livePrice);
    const unrealizedPnl = trustedValue.sub(totalCost);

    return {
      ...item,
      livePrice: livePrice.toFixed(2),
      currentValueFiat: currentValue.toFixed(2),
      trustedValueFiat: trustedValue.toFixed(2),
      unrealizedPnlFiat: unrealizedPnl.toFixed(2),
    };
  });
}

/**
 * GetPortfolioSummaryUseCase — Functional Sandwich Pattern.
 *
 * Encapsulates full portfolio summary orchestration and DTO mapping.
 * 1. (Impure Effect) Fetch base_currency from settings if targetCurrency not provided.
 * 2. (Impure Effect) Fetch holdings snapshot & KPIs from ports.
 * 3. (Pure Transformation) Calculate real-time unrealized PnL & return DTO.
 */
export class GetPortfolioSummaryUseCase {
  private readonly portfolioAnalyticsPort: IPortfolioAnalyticsPort;
  private readonly userSettingsPort?: IUserSettingsPort;
  private readonly metricsPort?: IMetricsPort;
  private readonly freshnessService: FifoChainFreshnessService;

  constructor(
    portfolioAnalyticsPort: IPortfolioAnalyticsPort,
    freshnessService: FifoChainFreshnessService,
    userSettingsPort?: IUserSettingsPort,
    metricsPort?: IMetricsPort,
  ) {
    this.portfolioAnalyticsPort = portfolioAnalyticsPort;
    this.freshnessService = freshnessService;
    this.userSettingsPort = userSettingsPort;
    this.metricsPort = metricsPort;
  }

  public async execute(
    req: GetPortfolioSummaryRequest = {},
  ): Promise<PortfolioSummaryResponse> {
    await this.freshnessService.ensureFresh();

    // 1. Impure Effect: Resolve target currency
    let currency = req.targetCurrency;
    if (!currency && this.userSettingsPort) {
      currency = (await this.userSettingsPort.getSetting('base_currency')) ?? 'USD';
    }
    currency = currency || 'USD';

    // 2. Impure Effect: Fetch holdings snapshot from port
    const rawHoldings = await this.portfolioAnalyticsPort.getHoldingsSnapshot(
      req.accountId,
      currency,
    );

    // 3. Pure Transformation: Calculate summary
    const calculatedHoldings = calculateHoldingsSummary(rawHoldings, req.livePrices);

    const holdings: PortfolioHoldingDto[] = calculatedHoldings.map((h) => ({
      id: h.assetId,
      symbol: h.symbol,
      amount: h.totalQty,
      trusted_amount: h.trustedQty,
      trusted_value_fiat: h.trustedValueFiat,
      avg_price_fiat: h.avgUnitCost,
      cost_basis_fiat: h.totalCostFiat,
      cost_basis: h.costBasis,
      basis_trust: h.basisTrust,
      live_price: h.livePrice,
      current_value_fiat: h.currentValueFiat,
      unrealized_pnl_fiat: h.unrealizedPnlFiat,
      currency: h.currency,
      portfolio_locations: h.portfolioLocations ?? [],
    }));

    // 4. Fetch metrics KPIs if metricsPort is available
    let metrics: PortfolioSummaryMetricsDto;
    if (this.metricsPort) {
      const kpis = await this.metricsPort.getKpis(currency);
      metrics = {
        rates_incomplete: kpis.ratesIncomplete,
        prices_incomplete: kpis.pricesIncomplete,
        excluded_flagged_lots: kpis.excludedFlaggedLots,
        total_equity_fiat: kpis.totalEquity,
        total_cost_basis_fiat: kpis.totalCostBasis,
        total_realized_pnl_fiat: kpis.totalRealizedPnl,
        total_unrealized_pnl_fiat: kpis.totalUnrealizedPnl,
        total_pnl_fiat:
          kpis.totalUnrealizedPnl === null
            ? null
            : new Decimal(kpis.totalRealizedPnl)
                .add(new Decimal(kpis.totalUnrealizedPnl))
                .toFixed(2),
        currency: kpis.currency,
      };
    } else {
      const excludedFlaggedLots = calculatedHoldings.reduce(
        (sum, h) => sum + (h.basisTrust.kind === 'TRUSTED' ? 0 : h.basisTrust.excludedLotCount),
        0,
      );
      const allHoldingsUntrusted =
        calculatedHoldings.length > 0 &&
        calculatedHoldings.every((h) => h.basisTrust.kind === 'UNTRUSTED');
      const totals = sumValuedHoldings(calculatedHoldings, (h) => {
        if (h.currentValueFiat === undefined) return undefined;
        if (
          h.basisTrust.kind !== 'UNTRUSTED' &&
          (h.costBasis === null || !isConvertible(h.costBasis))
        ) {
          return undefined;
        }
        return {
          value: h.currentValueFiat,
          trustedValue:
            h.basisTrust.kind === 'UNTRUSTED'
              ? null
              : (h.trustedValueFiat ?? h.currentValueFiat),
          costBasis: h.basisTrust.kind === 'UNTRUSTED' ? null : h.totalCostFiat,
        };
      });

      metrics = {
        rates_incomplete: calculatedHoldings.some(
          (h) => h.costBasis !== null && !isConvertible(h.costBasis),
        ),
        prices_incomplete: calculatedHoldings.some(
          (h) =>
            h.currentValueFiat === undefined &&
            (h.basisTrust.kind === 'UNTRUSTED' ||
              (h.costBasis !== null && isConvertible(h.costBasis))),
        ),
        excluded_flagged_lots: excludedFlaggedLots,
        total_equity_fiat: totals.equity,
        total_cost_basis_fiat: allHoldingsUntrusted ? null : totals.costBasis,
        total_realized_pnl_fiat: '0.00',
        total_unrealized_pnl_fiat: allHoldingsUntrusted ? null : totals.unrealized,
        total_pnl_fiat: allHoldingsUntrusted ? null : addRealized(totals, '0.00'),
        currency,
      };
    }

    return { metrics, holdings };
  }
}
