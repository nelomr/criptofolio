import { Money } from "../../value-objects/Money";

export interface ValuedHoldingFigures {
  value: string;
  trustedValue: string | null;
  costBasis: string | null;
}

export interface ValuationTotals {
  equity: string;
  costBasis: string | null;
  unrealized: string | null;
}

export function sumValuedHoldings<T>(
  holdings: readonly T[],
  valueOf: (h: T) => ValuedHoldingFigures | undefined,
): ValuationTotals {
  let equity = new Money("0");
  let trustedEquity = new Money("0");
  let costBasis = new Money("0");
  let valuedCount = 0;
  let trustedCount = 0;

  for (const holding of holdings) {
    const valued = valueOf(holding);
    if (valued === undefined) continue;
    valuedCount += 1;
    equity = equity.add(new Money(valued.value));
    if (valued.trustedValue !== null && valued.costBasis !== null) {
      trustedCount += 1;
      trustedEquity = trustedEquity.add(new Money(valued.trustedValue));
      costBasis = costBasis.add(new Money(valued.costBasis));
    }
  }

  if (valuedCount > 0 && trustedCount === 0) {
    return {
      equity: equity.toFixed(2),
      costBasis: null,
      unrealized: null,
    };
  }

  return {
    equity: equity.toFixed(2),
    costBasis: costBasis.toFixed(2),
    unrealized: trustedEquity.sub(costBasis).toFixed(2),
  };
}

export function addRealized(
  totals: ValuationTotals,
  realized: string | null,
): string | null {
  if (totals.unrealized === null || realized === null) {
    return null;
  }
  return new Money(realized).add(new Money(totals.unrealized)).toFixed(2);
}
