import {
  applyShock,
  breakevenPrice,
  concentrationOf,
  positionValueAt,
  type BreakevenOutcome,
  type ConcentrationOutcome,
  type PositionValueOutcome,
  type ScenarioHolding,
  type ShockInput,
  type ShockOutcome,
} from '@criptofolio/core-domain';
import { isConvertible } from '@criptofolio/shared-types';
import type { GetPortfolioSummaryUseCase, PortfolioHoldingDto } from './GetPortfolioSummaryUseCase.js';

export interface ScenarioScope {
  targetCurrency: string;
  livePrices?: Map<string, string>;
}

/** Every figure is in the summary's currency, so each outcome states it. */
type InCurrency<T> = T & { currency: string };

/**
 * A holding is valued when it carries a current value and either its basis is UNTRUSTED (so
 * market value is preserved for equity/shock/concentration while basis stays null) or its
 * trustworthy cost basis is convertible.
 */
function toScenarioHolding(holding: PortfolioHoldingDto): ScenarioHolding {
  const isUntrusted = holding.basis_trust.kind === 'UNTRUSTED';
  const hasConvertibleBasis =
    holding.cost_basis !== null && isConvertible(holding.cost_basis);
  const resolved =
    isUntrusted || hasConvertibleBasis ? holding.current_value_fiat : undefined;

  return {
    symbol: holding.symbol,
    quantity: holding.amount,
    trustedQuantity: holding.trusted_amount,
    basisTrust: holding.basis_trust,
    costBasisFiat: isUntrusted ? null : holding.cost_basis_fiat,
    costBasis: isUntrusted ? null : holding.cost_basis,
    ...(resolved === undefined ? {} : { currentValue: resolved }),
  };
}

/**
 * Functional sandwich: read the whole portfolio, hand it to a pure function, return the outcome.
 * The what-if arithmetic lives in core-domain; this class only maps and delegates.
 */
export class GetPortfolioScenarioUseCase {
  private readonly portfolioSummary: Pick<GetPortfolioSummaryUseCase, 'execute'>;

  constructor(portfolioSummary: Pick<GetPortfolioSummaryUseCase, 'execute'>) {
    this.portfolioSummary = portfolioSummary;
  }

  private async read(scope: ScenarioScope): Promise<{ holdings: ScenarioHolding[]; currency: string }> {
    const response = await this.portfolioSummary.execute({
      targetCurrency: scope.targetCurrency,
      livePrices: scope.livePrices,
    });
    return { holdings: response.holdings.map(toScenarioHolding), currency: response.metrics.currency };
  }

  async positionValue(
    request: ScenarioScope & { symbol: string; hypotheticalPrice: string },
  ): Promise<InCurrency<PositionValueOutcome>> {
    const { holdings, currency } = await this.read(request);
    return { ...positionValueAt(holdings, request.symbol, request.hypotheticalPrice), currency };
  }

  async breakeven(request: ScenarioScope & { symbol: string }): Promise<InCurrency<BreakevenOutcome>> {
    const { holdings, currency } = await this.read(request);
    return { ...breakevenPrice(holdings, request.symbol), currency };
  }

  async portfolioShock(request: ScenarioScope & { shock: ShockInput }): Promise<InCurrency<ShockOutcome>> {
    const { holdings, currency } = await this.read(request);
    return { ...applyShock(holdings, request.shock), currency };
  }

  async concentration(request: ScenarioScope): Promise<InCurrency<ConcentrationOutcome>> {
    const { holdings, currency } = await this.read(request);
    return { ...concentrationOf(holdings), currency };
  }
}
