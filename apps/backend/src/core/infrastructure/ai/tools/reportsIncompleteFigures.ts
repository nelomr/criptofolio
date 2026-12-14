function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isUntrustedBasis(basisTrust: unknown): boolean {
  return (
    isRecord(basisTrust) &&
    typeof basisTrust.kind === 'string' &&
    basisTrust.kind !== 'TRUSTED'
  );
}

function hasUntrustedHolding(holdings: unknown): boolean {
  return (
    Array.isArray(holdings) &&
    holdings.some((holding) => isRecord(holding) && isUntrustedBasis(holding.basisTrust))
  );
}

function flagsSet(holder: unknown): boolean {
  if (!isRecord(holder)) return false;
  return (
    holder.ratesIncomplete === true ||
    holder.pricesIncomplete === true ||
    (typeof holder.excludedFlaggedLots === 'number' && holder.excludedFlaggedLots > 0)
  );
}

function sectionIncomplete(section: unknown): boolean {
  if (!isRecord(section)) return false;
  return (
    flagsSet(section.metrics) ||
    hasUntrustedHolding(section.ranked) ||
    hasUntrustedHolding(section.unvalued)
  );
}

/**
 * Whether a real tool result tells the user that a total or holding figure is partial.
 * `portfolio_summary` nests the flags under `payload.metrics`, `kpis` carries them directly on
 * `payload`, `account_holdings` nests sections under `payload.sections`, and `holding_detail`
 * carries `payload.holding.basisTrust`; a truncated result has no payload at all, so it never
 * claims anything here.
 */
export function reportsIncompleteFigures(result: unknown): boolean {
  if (!isRecord(result) || result.kind !== 'ok') return false;
  const payload = result.payload;
  if (!isRecord(payload)) return false;
  if (flagsSet(payload) || sectionIncomplete(payload)) return true;
  if (isRecord(payload.holding) && isUntrustedBasis(payload.holding.basisTrust)) return true;
  if (Array.isArray(payload.sections) && payload.sections.some(sectionIncomplete)) return true;
  return false;
}
