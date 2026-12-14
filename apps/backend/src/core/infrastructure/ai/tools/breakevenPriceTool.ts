import { z } from 'zod';
import { createTool } from '@mastra/core/tools';
import {
  breakevenPriceInputSchema,
  holdingBasisTrustSchema,
  preciseAmountSchema,
  UNTRUSTWORTHY_BASIS_FLAGS,
} from '@criptofolio/shared-types';
import { advisorRequestContextSchema } from '../advisorRequestContext.js';
import { enforceBudget, type RunBudgetTracker } from './enforceBudget.js';
import type { PortfolioScenarioUseCaseLike } from './scenarioUseCase.js';

const payloadSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('computed'),
      symbol: z.string(),
      avgUnitCost: preciseAmountSchema,
      basisTrust: holdingBasisTrustSchema,
      currency: z.string(),
    })
    .strict(),
  z.object({ kind: z.literal('not_held'), symbol: z.string(), currency: z.string() }).strict(),
  z.object({ kind: z.literal('unconvertible_cost_basis'), symbol: z.string(), currency: z.string() }).strict(),
  z
    .object({
      kind: z.literal('untrusted_cost_basis'),
      symbol: z.string(),
      excludedLotCount: z.number().int().min(1),
      flags: z.array(z.enum(UNTRUSTWORTHY_BASIS_FLAGS)).min(1),
      currency: z.string(),
    })
    .strict(),
  z.object({ kind: z.literal('zero_quantity'), symbol: z.string(), currency: z.string() }).strict(),
]);

export const breakevenPriceToolOutputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ok'), payload: payloadSchema }).strict(),
  z
    .object({
      kind: z.literal('truncated'),
      maxChars: z.number().int().positive(),
      actualChars: z.number().int().positive(),
    })
    .strict(),
]);

export interface BreakevenPriceToolConfig {
  maxChars: number;
  runBudgetTracker?: RunBudgetTracker;
  livePrices?: (currency: string) => Promise<Map<string, string>>;
}

export function breakevenPriceTool(
  useCase: Pick<PortfolioScenarioUseCaseLike, 'breakeven'>,
  config: BreakevenPriceToolConfig,
) {
  return createTool({
    id: 'breakeven_price',
    description:
      "The average unit cost of one held asset over its trustworthy open lots: its trustworthy cost basis divided by its trustworthy quantity held, which is the price at which selling those lots would neither gain nor lose before fees and taxes. The cost basis is the holdings figure, which can differ from the one in kpis. If the cost basis cannot be converted or all open lots have untrusted cost basis, the result says so (`unconvertible_cost_basis` or `untrusted_cost_basis`) instead of giving a number. Read-only.",
    inputSchema: breakevenPriceInputSchema,
    outputSchema: breakevenPriceToolOutputSchema,
    requestContextSchema: advisorRequestContextSchema,
    execute: async (inputData, { requestContext }) => {
      const targetCurrency = requestContext.get('baseCurrency');
      const outcome = await useCase.breakeven({
        targetCurrency,
        livePrices: await config.livePrices?.(targetCurrency),
        symbol: inputData.symbol,
      });
      return enforceBudget(outcome, config.maxChars, config.runBudgetTracker);
    },
  });
}
