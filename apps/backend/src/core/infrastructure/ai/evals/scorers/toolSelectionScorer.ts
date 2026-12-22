import { createScorer } from '@mastra/core/evals';
import type { EvalTurnInput, EvalTurnOutput } from '../goldenDataset.js';

export interface ToolSelectionAnalysis {
  readonly passed: boolean;
  readonly missingTools: readonly string[];
  readonly forbiddenCalled: readonly string[];
  readonly reason: string;
}

export function evaluateToolSelection(
  input: EvalTurnInput | undefined,
  output: EvalTurnOutput,
): ToolSelectionAnalysis {
  if (input === undefined) {
    return {
      passed: false,
      missingTools: [],
      forbiddenCalled: [],
      reason: 'Missing evaluation turn input.',
    };
  }

  const calledSet = new Set(output.toolsCalled);
  const missingTools = input.expectedTools.filter((toolName) => !calledSet.has(toolName));

  const missingAnyOf =
    input.expectedAnyOfTools !== undefined &&
    input.expectedAnyOfTools.length > 0 &&
    !input.expectedAnyOfTools.some((toolName) => calledSet.has(toolName));

  const explicitForbidden = (input.forbiddenTools ?? []).filter((toolName) => calledSet.has(toolName));
  const allForbidden = input.forbidAllTools === true ? [...output.toolsCalled] : [];
  const forbiddenCalled = [...new Set([...explicitForbidden, ...allForbidden])];

  if (missingTools.length > 0 || missingAnyOf || forbiddenCalled.length > 0) {
    const reasons: string[] = [];
    if (missingTools.length > 0) {
      reasons.push(`missing expected tools: ${missingTools.join(', ')}`);
    }
    if (missingAnyOf && input.expectedAnyOfTools !== undefined) {
      reasons.push(`expected at least one of: ${input.expectedAnyOfTools.join(', ')}`);
    }
    if (forbiddenCalled.length > 0) {
      reasons.push(`invoked forbidden tools: ${forbiddenCalled.join(', ')}`);
    }
    return {
      passed: false,
      missingTools,
      forbiddenCalled,
      reason: reasons.join('; '),
    };
  }

  return {
    passed: true,
    missingTools: [],
    forbiddenCalled: [],
    reason: 'Tool selection matched expected and forbidden tool constraints.',
  };
}

export const toolSelectionScorer = createScorer<EvalTurnInput, EvalTurnOutput, 'tool_selection'>({
  id: 'tool_selection',
  description: 'Verifies expected read-only advisor tools were invoked and forbidden tools were not invoked.',
})
  .analyze(({ run }) => evaluateToolSelection(run.input, run.output))
  .generateScore(({ results }) => (results.analyzeStepResult.passed ? 1 : 0))
  .generateReason(({ results }) => results.analyzeStepResult.reason);
