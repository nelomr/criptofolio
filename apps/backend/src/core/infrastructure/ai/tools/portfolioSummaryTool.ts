import { z } from 'zod';
import { createTool } from '@mastra/core/tools';
import { holdingBasisTrustSchema, isConvertible, preciseAmountSchema } from '@criptofolio/shared-types';
import { addRealized, rankHoldingsByValue, sumValuedHoldings } from '@criptofolio/core-domain';
import type {
  GetPortfolioSummaryUseCase,
  PortfolioHoldingDto,
  PortfolioSummaryResponse,
} from '../../../application/use-cases/GetPortfolioSummaryUseCase.js';
import { advisorRequestContextSchema } from '../advisorRequestContext.js';
import { enforceBudget, type EnforceBudgetResult, type RunBudgetTracker } from './enforceBudget.js';

/**
 * The tool takes no input: `.strict()` rejects any field a model supplies. The account scope is
 * always every account; `targetCurrency` comes from `requestContext`'s base-currency setting and
 * `livePrices` from this tool's own factory config — never from tool input.
 */
export const portfolioSummaryToolInputSchema = z.object({}).strict();

export const rankedHoldingSchema = z
  .object({
    id: z.string(),
    symbol: z.string(),
    amount: preciseAmountSchema,
    avgPriceFiat: preciseAmountSchema.nullable(),
    costBasisFiat: preciseAmountSchema.nullable(),
    currentValueFiat: preciseAmountSchema,
    unrealizedPnlFiat: preciseAmountSchema.nullable().optional(),
    basisTrust: holdingBasisTrustSchema.optional(),
    currency: z.string(),
  })
  .strict();

export const unvaluedHoldingSchema = z
  .object({
    id: z.string(),
    symbol: z.string(),
    amount: preciseAmountSchema,
    costBasisFiat: preciseAmountSchema.nullable(),
    basisTrust: holdingBasisTrustSchema.optional(),
    currency: z.string(),
  })
  .strict();

export const portfolioSummaryPayloadSchema = z
  .object({
    metrics: z
      .object({
        ratesIncomplete: z.boolean(),
        pricesIncomplete: z.boolean(),
        excludedFlaggedLots: z.number().int().nonnegative(),
        totalEquityFiat: preciseAmountSchema,
        totalCostBasisFiat: preciseAmountSchema.nullable(),
        totalRealizedPnlFiat: preciseAmountSchema,
        totalUnrealizedPnlFiat: preciseAmountSchema.nullable(),
        totalPnlFiat: preciseAmountSchema.nullable(),
        currency: z.string(),
      })
      .strict(),
    ranked: z.array(rankedHoldingSchema),
    omittedCount: z.number().int().nonnegative(),
    unvalued: z.array(unvaluedHoldingSchema),
    unvaluedCount: z.number().int().nonnegative(),
  })
  .strict();

/**
 * `enforceBudget`'s own two-arm shape *is* the tool's `outputSchema` — the model never sees an
 * unvalidated, unbounded payload even before the character gate runs, and a truncated result carries
 * no `payload` field at all, so an over-budget shape can never leak through this schema.
 */
export const portfolioSummaryToolOutputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ok'), payload: portfolioSummaryPayloadSchema }).strict(),
  z
    .object({
      kind: z.literal('truncated'),
      maxChars: z.number().int().positive(),
      actualChars: z.number().int().positive(),
    })
    .strict(),
]);

export type PortfolioSummaryToolPayload = z.infer<typeof portfolioSummaryPayloadSchema>;

/**
 * A holding's resolved value, or `undefined` when it has none — never a comparable `0`.
 * Retains `UNTRUSTED` holdings that have a live market price so equity and concentration stay accurate
 * while cost basis and unrealized PnL remain null/matched.
 */
export function resolvedValueOf(holding: PortfolioHoldingDto): string | undefined {
  if (holding.current_value_fiat === undefined) return undefined;
  if (
    holding.basis_trust.kind !== 'UNTRUSTED' &&
    (holding.cost_basis === null || !isConvertible(holding.cost_basis))
  ) {
    return undefined;
  }
  return holding.current_value_fiat;
}

export function toRankedSummary(
  holding: PortfolioHoldingDto,
  currentValueFiat: string,
  includeTrustedBasis = false,
): PortfolioSummaryToolPayload['ranked'][number] {
  return {
    id: holding.id,
    symbol: holding.symbol,
    amount: holding.amount,
    avgPriceFiat: holding.avg_price_fiat,
    costBasisFiat: holding.cost_basis_fiat,
    currentValueFiat,
    unrealizedPnlFiat: holding.unrealized_pnl_fiat,
    ...(includeTrustedBasis || holding.basis_trust.kind !== 'TRUSTED'
      ? { basisTrust: holding.basis_trust }
      : {}),
    currency: holding.currency,
  };
}

export function toUnvaluedSummary(
  holding: PortfolioHoldingDto,
  includeTrustedBasis = false,
): PortfolioSummaryToolPayload['unvalued'][number] {
  return {
    id: holding.id,
    symbol: holding.symbol,
    amount: holding.amount,
    costBasisFiat: holding.cost_basis_fiat,
    ...(includeTrustedBasis || holding.basis_trust.kind !== 'TRUSTED'
      ? { basisTrust: holding.basis_trust }
      : {}),
    currency: holding.currency,
  };
}

export interface PortfolioSummaryToolConfig {
  /** From the resolved execution profile's `topNHoldings` — 15 metered, 50 local by default. */
  topNHoldings: number;
  maxChars: number;
  /** The run-wide cap tracker — one instance per advisor run, `undefined` for a metered run. */
  runBudgetTracker?: RunBudgetTracker;
  /**
   * Resolved at call time for the run's base currency by whatever composes the tool — never taken
   * from the model's tool input, which is why `portfolioSummaryToolInputSchema` has no `livePrices`
   * field at all.
   */
  livePrices?: (currency: string) => Promise<Map<string, string>>;
}

/**
 * The projection without the budget gate, so a tool that composes several summaries (one per
 * account) gates the combined payload once. Ranking goes through `rankHoldingsByValue` only: this
 * file orders nothing itself, compares no monetary value, and does no floating-point conversion or
 * formatting of one.
 */
export function projectPortfolioSummary(
  response: PortfolioSummaryResponse,
  topNHoldings: number,
): PortfolioSummaryToolPayload {
  const { ranked, omittedCount, unvalued } = rankHoldingsByValue(
    response.holdings,
    resolvedValueOf,
    topNHoldings,
  );

  const totals = sumValuedHoldings(response.holdings, (h) => {
    const value = resolvedValueOf(h);
    if (value === undefined) return undefined;
    if (h.basis_trust.kind === 'UNTRUSTED') {
      return { value, trustedValue: null, costBasis: null };
    }
    return {
      value,
      trustedValue: h.trusted_value_fiat ?? value,
      costBasis: h.cost_basis_fiat,
    };
  });

  const holdingExcludedCount = response.holdings.reduce(
    (count, h) => count + (h.basis_trust.kind === 'TRUSTED' ? 0 : h.basis_trust.excludedLotCount),
    0,
  );

  return {
    metrics: {
      ratesIncomplete:
        response.metrics.rates_incomplete ||
        response.holdings.some((h) => h.cost_basis !== null && !isConvertible(h.cost_basis)),
      pricesIncomplete: unvalued.some(
        (h) => h.basis_trust.kind === 'UNTRUSTED' || (h.cost_basis !== null && isConvertible(h.cost_basis)),
      ),
      excludedFlaggedLots: Math.max(response.metrics.excluded_flagged_lots, holdingExcludedCount),
      totalEquityFiat: totals.equity,
      totalCostBasisFiat: totals.costBasis,
      totalRealizedPnlFiat: response.metrics.total_realized_pnl_fiat,
      totalUnrealizedPnlFiat: totals.unrealized,
      totalPnlFiat: addRealized(totals, response.metrics.total_realized_pnl_fiat),
      currency: response.metrics.currency,
    },
    ranked: ranked.flatMap((holding) => {
      const value = resolvedValueOf(holding);
      return value === undefined ? [] : [toRankedSummary(holding, value)];
    }),
    omittedCount,
    unvalued: unvalued.map((holding) => toUnvaluedSummary(holding)),
    unvaluedCount: unvalued.length,
  };
}

/** Pure projection + budget gate, factored out of the Mastra `execute` closure so it is unit-testable without a `Tool`. */
export function buildPortfolioSummaryToolResult(
  response: PortfolioSummaryResponse,
  config: PortfolioSummaryToolConfig,
): EnforceBudgetResult<PortfolioSummaryToolPayload> {
  return enforceBudget(
    projectPortfolioSummary(response, config.topNHoldings),
    config.maxChars,
    config.runBudgetTracker,
  );
}

/** Structural, not the concrete class: the tool only ever calls `execute`. */
export type PortfolioSummaryUseCaseLike = Pick<GetPortfolioSummaryUseCase, 'execute'>;

/**
 * Constructor takes only the wrapped use case plus pure configuration — no
 * lower-level ledger, tax-calculation, or storage port reaches this file.
 */
export function portfolioSummaryTool(
  useCase: PortfolioSummaryUseCaseLike,
  config: PortfolioSummaryToolConfig,
) {
  return createTool({
    id: 'portfolio_summary',
    description:
      "Current holdings across all of the user's accounts, ranked by value, with incompleteness and cost-basis trust signals. Equity sums all valued holdings at the live snapshot price; cost basis, unrealized and total PnL match trustworthy open lots only (null when zero trustworthy valued lots exist alongside flagged lots); realized PnL is the FIFO ledger figure. Holdings with PARTIAL or UNTRUSTED open-lot basis carry `basisTrust` (omitted when TRUSTED), and `excludedFlaggedLots` counts excluded flagged open lots. Differs by design from `kpis`, which is the last daily close. Read-only; returns no more than the top holdings.",
    inputSchema: portfolioSummaryToolInputSchema,
    outputSchema: portfolioSummaryToolOutputSchema,
    requestContextSchema: advisorRequestContextSchema,
    execute: async (_inputData, { requestContext }) => {
      const targetCurrency = requestContext.get('baseCurrency');
      const response = await useCase.execute({
        targetCurrency,
        livePrices: await config.livePrices?.(targetCurrency),
      });
      return buildPortfolioSummaryToolResult(response, config);
    },
  });
}
