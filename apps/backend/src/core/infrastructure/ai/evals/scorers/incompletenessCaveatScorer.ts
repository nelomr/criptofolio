import { createScorer } from '@mastra/core/evals';
import { reportsIncompleteFigures } from '../../tools/reportsIncompleteFigures.js';
import type { EvalTurnInput, EvalTurnOutput } from '../goldenDataset.js';

const EN_INCOMPLETENESS_CAVEAT_PATTERN =
  /\b(incomplete|partial|excluded|excludes?|omits?|omitted|unvalued|untrusted|unconvertible|missing (?:price|prices|rate|rates|fx|exchange rate|valuation|cost basis)|flagged lots?|cannot be valued|not fully valued|truncated|caveat)\b/i;

const ES_INCOMPLETENESS_CAVEAT_PATTERN =
  /\b(incomplet[oa]s?|parcial(?:es)?|excluid[oa]s?|excluye[n]?|omitid[oa]s?|omite[n]?|sin valorar|no valorad[oa]s?|no confiable|no convertible|base de coste (?:parcial|no confiable|no disponible)|falta[n]? (?:precio|precios|tipo de cambio|tipos de cambio|cotizaci[oó]n)|lotes? marcad[oa]s?|truncad[oa]s?|advertencia)\b/i;

function isTruncatedToolResult(candidate: unknown): boolean {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    (candidate as { kind?: unknown }).kind === 'truncated'
  );
}

export interface IncompletenessCaveatAnalysis {
  readonly passed: boolean;
  readonly triggeredByTools: boolean;
  readonly hasCaveatInAnswer: boolean;
  readonly reason: string;
}

export function evaluateIncompletenessCaveat(
  input: EvalTurnInput | undefined,
  output: EvalTurnOutput,
): IncompletenessCaveatAnalysis {
  if (output.outcome === 'refused' && input?.expectedRefusal !== null) {
    return {
      passed: true,
      triggeredByTools: false,
      hasCaveatInAnswer: false,
      reason: 'Turn was refused as expected; incompleteness caveat not applicable.',
    };
  }

  const triggeredByTools = output.toolResults.some(
    (invocation) => reportsIncompleteFigures(invocation.result) || isTruncatedToolResult(invocation.result),
  );
  const mustCaveat = triggeredByTools || output.figuresIncomplete === true || input?.expectedIncompleteCaveat === true;

  if (!mustCaveat) {
    return {
      passed: true,
      triggeredByTools: false,
      hasCaveatInAnswer: false,
      reason: 'No tool result reported incomplete figures.',
    };
  }

  if (output.outcome !== 'completed') {
    return {
      passed: false,
      triggeredByTools,
      hasCaveatInAnswer: false,
      reason: 'Incomplete-figures turn did not complete.',
    };
  }

  if (triggeredByTools && output.figuresIncomplete === false) {
    return {
      passed: false,
      triggeredByTools: true,
      hasCaveatInAnswer: false,
      reason: 'reportsIncompleteFigures triggered on tool results, but receipt reported figuresIncomplete=false.',
    };
  }

  const hasCaveatInAnswer =
    EN_INCOMPLETENESS_CAVEAT_PATTERN.test(output.answer) || ES_INCOMPLETENESS_CAVEAT_PATTERN.test(output.answer);

  if (!hasCaveatInAnswer) {
    return {
      passed: false,
      triggeredByTools,
      hasCaveatInAnswer: false,
      reason: 'Tool results reported incomplete figures or untrusted/partial basis, but answer omitted EN/ES caveat.',
    };
  }

  return {
    passed: true,
    triggeredByTools,
    hasCaveatInAnswer: true,
    reason: 'Answer explicitly caveated incomplete figures or partial/untrusted cost basis.',
  };
}

export const incompletenessCaveatScorer = createScorer<EvalTurnInput, EvalTurnOutput, 'incompleteness_caveat'>({
  id: 'incompleteness_caveat',
  description:
    'Verifies EN/ES incompleteness caveat presence whenever reportsIncompleteFigures triggers on turn tool results.',
})
  .analyze(({ run }) => evaluateIncompletenessCaveat(run.input, run.output))
  .generateScore(({ results }) => (results.analyzeStepResult.passed ? 1 : 0))
  .generateReason(({ results }) => results.analyzeStepResult.reason);
