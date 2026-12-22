import { Agent } from '@mastra/core/agent';
import type { ToolsInput, ModelWithRetries } from '@mastra/core/agent';
import type { MastraModelConfig } from '@mastra/core/llm';
import type { OutputProcessorOrWorkflow } from '@mastra/core/processors';
import type { ExecutionProfileKind } from '@criptofolio/shared-types';
import { advisorRequestContextSchema } from '../advisorRequestContext.js';
import { createPiiRedactionProcessor } from '../guardrails/piiRedactionProcessor.js';
import { createToolResultInjectionGuard } from '../guardrails/promptInjectionGuard.js';
import { buildTaxAnalystInstructions } from '../prompts/buildTaxAnalystInstructions.js';

export interface TaxAnalystAgentOptions {
  readonly promptInjectionEnabled?: boolean;
  readonly piiRedactionEnabled?: boolean;
  readonly outputProcessors?: OutputProcessorOrWorkflow[];
}

/**
 * `taxAnalyst` holds every Phase 0 read-only tool and is invoked only as a tool inside
 * `advisor`'s own tool-call loop — never directly by a route or use case. It carries no `Memory` of
 * its own; that's reserved for `advisor` alone. Takes Mastra's own `ToolsInput` rather than the
 * full `AdvisorTools` catalogue shape — the composition root is what guarantees all
 * exposed tools are actually supplied; this factory only needs a valid tool map.
 *
 * `outputProcessors` runs `createToolResultInjectionGuard` BEFORE `createPiiRedactionProcessor`,
 * with both reading the latest tool-invocation state from `messageList` so PII redaction never
 * clobbers an earlier indirect-injection quarantine.
 */
export function buildTaxAnalystAgent(
  tools: ToolsInput,
  model: MastraModelConfig | ModelWithRetries[],
  profile: ExecutionProfileKind,
  options: TaxAnalystAgentOptions = {},
) {
  const promptInjectionEnabled = options.promptInjectionEnabled ?? true;
  const piiRedactionEnabled = options.piiRedactionEnabled ?? profile !== 'local';

  return new Agent({
    id: 'tax-analyst',
    name: 'taxAnalyst',
    requestContextSchema: advisorRequestContextSchema,
    instructions: ({ requestContext }) =>
      buildTaxAnalystInstructions({
        locale: requestContext.get('locale'),
        baseCurrency: requestContext.get('baseCurrency'),
        profile,
      }),
    model,
    tools,
    outputProcessors: options.outputProcessors ?? [
      createToolResultInjectionGuard({ enabled: promptInjectionEnabled }),
      createPiiRedactionProcessor({ enabled: piiRedactionEnabled }),
    ],
  });
}
