import { randomUUID } from 'node:crypto';
import { createOllama } from 'ollama-ai-provider-v2';
import type { MastraModelConfig } from '@mastra/core/llm';
import { RequestContext } from '@mastra/core/request-context';
import type { Memory } from '@mastra/memory';
import type { AdvisorToolName } from '@criptofolio/shared-types';
import type { IAdvisorPort } from '../../domain/ports/IAdvisorPort.js';
import type { AdvisorRequest } from '../../domain/models/AdvisorRequest.js';
import type { AdvisorEvent } from '../../domain/models/AdvisorEvent.js';
import type { AdvisorRunReceiptDraft } from '../../domain/models/AdvisorRunReceipt.js';
import type { IUserSettingsPort } from '../../domain/ports/IUserSettingsPort.js';
import type { ICryptographyPort } from '../../domain/ports/ICryptographyPort.js';
import type { IVaultCredentialsPort } from '../../domain/ports/IVaultCredentialsPort.js';
import { resolveChainForRequest } from './models/resolveChainForRequest.js';
import { readExecutionProfiles } from './models/executionProfilesSettings.js';
import { buildModelChainConfig, type ModelChainConfigEntry } from './models/buildModelChainConfig.js';
import type { ResolvedChainEntry } from './models/resolvedChainEntry.js';
import { resolveToolBudget, resolveRunBudget } from './models/resolveToolBudget.js';
import type { ResolvedExecutionProfile } from './models/resolveExecutionProfile.js';
import { createRunBudgetTracker, type RunBudgetTracker } from './tools/enforceBudget.js';
import { buildImplementedTools, type ToolUseCases, type ToolConfigs } from './tools/index.js';
import { selectExposedTools } from './tools/toolExposure.js';
import { buildTaxAnalystAgent } from './agents/taxAnalyst.js';
import { buildAdvisorAgent } from './agents/advisor.js';
import { streamWithAdvisor } from './agents/runAdvisor.js';
import type { AdvisorRequestContextValues } from './advisorRequestContext.js';
import { bffLogger } from '../../utils/logger.js';
import { isStreamChunkLike, applyChunk, freezeReceipt } from './mastraChunk.js';

const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/api';

interface AuxiliaryModelSelection {
  readonly model: MastraModelConfig;
  readonly providerOptions?: { ollama: { options: { num_ctx: number } } };
}

function toAuxiliarySelection(configEntry: ModelChainConfigEntry): AuxiliaryModelSelection {
  return configEntry.kind === 'local-daemon'
    ? { model: configEntry.model, providerOptions: configEntry.providerOptions }
    : { model: configEntry.model };
}

function resolveModerationSelection(
  entries: readonly ResolvedChainEntry[],
  modelConfig: readonly ModelChainConfigEntry[],
  primaryConfig: ModelChainConfigEntry,
  primaryEntry: ResolvedChainEntry,
  moderationModelId: string | undefined,
  ollamaBaseURL: string | undefined,
): AuxiliaryModelSelection {
  if (moderationModelId === undefined) {
    return toAuxiliarySelection(primaryConfig);
  }

  const matchedIndex = entries.findIndex(
    (entry) => entry.modelId === moderationModelId || `${entry.providerId}/${entry.modelId}` === moderationModelId,
  );
  if (matchedIndex >= 0) {
    const matchedConfig = modelConfig[matchedIndex];
    if (matchedConfig !== undefined) {
      return toAuxiliarySelection(matchedConfig);
    }
  }

  const baseURL = ollamaBaseURL ?? DEFAULT_OLLAMA_BASE_URL;
  const slashIndex = moderationModelId.indexOf('/');
  if (slashIndex > 0) {
    const prefixProvider = moderationModelId.slice(0, slashIndex);
    const subModelId = moderationModelId.slice(slashIndex + 1);
    if (prefixProvider === 'ollama' && subModelId.length > 0) {
      return {
        model: createOllama({ baseURL })(subModelId),
        ...(primaryConfig.kind === 'local-daemon' ? { providerOptions: primaryConfig.providerOptions } : {}),
      };
    }
    const credentialedMatch = entries.find((entry) => entry.providerId === prefixProvider && 'apiKey' in entry);
    if (credentialedMatch !== undefined && 'apiKey' in credentialedMatch && subModelId.length > 0) {
      return {
        model: { id: `${credentialedMatch.providerId}/${subModelId}`, apiKey: credentialedMatch.apiKey },
      };
    }
  }

  if (primaryEntry.providerId === 'ollama') {
    return {
      model: createOllama({ baseURL })(moderationModelId),
      ...(primaryConfig.kind === 'local-daemon' ? { providerOptions: primaryConfig.providerOptions } : {}),
    };
  }

  if ('apiKey' in primaryEntry) {
    return {
      model: { id: `${primaryEntry.providerId}/${moderationModelId}`, apiKey: primaryEntry.apiKey },
    };
  }

  return toAuxiliarySelection(primaryConfig);
}

export interface MastraAdvisorAdapterDeps {
  userSettingsPort: IUserSettingsPort;
  cryptographyPort: ICryptographyPort;
  vaultPort: IVaultCredentialsPort;
  toolUseCases: ToolUseCases;
  /** Constructed once by the composition root against `ai-advisor.db`, never per request —
   * `observationalMemory: false` belongs on *this* instance's own construction, since a
   * per-call `AgentMemoryOption.options` has no such field to carry it. */
  memory: Memory;
  ollamaBaseURL?: string;
}

function buildToolConfigs(
  profile: ResolvedExecutionProfile,
  request: AdvisorRequest,
  runBudgetTracker: RunBudgetTracker,
): ToolConfigs {
  const maxCharsFor = (tool: AdvisorToolName): number => resolveToolBudget(tool, profile);
  return {
    portfolioSummary: {
      topNHoldings: profile.settings.topNHoldings,
      maxChars: maxCharsFor('portfolio_summary'),
      runBudgetTracker,
    },
    fiscalIntegrity: { maxChars: maxCharsFor('fiscal_integrity'), runBudgetTracker },
    tokenHistory: {
      lotsPageSize: profile.settings.lotsPageSize,
      maxChars: maxCharsFor('token_history'),
      runBudgetTracker,
    },
    assetAllocation: {
      topNHoldings: profile.settings.topNHoldings,
      maxChars: maxCharsFor('asset_allocation'),
      runBudgetTracker,
    },
    riskMetrics: { maxChars: maxCharsFor('risk_metrics'), runBudgetTracker },
    kpis: { maxChars: maxCharsFor('kpis'), runBudgetTracker },
    drawdownCurve: { maxChars: maxCharsFor('drawdown_curve'), runBudgetTracker },
    performanceHistory: { maxChars: maxCharsFor('performance_history'), runBudgetTracker },
    volatilityHeatmap: { maxChars: maxCharsFor('volatility_heatmap'), runBudgetTracker },
    spanishTaxReport: { maxChars: maxCharsFor('spanish_tax_report'), runBudgetTracker },
    livePrices: { maxChars: maxCharsFor('live_prices'), currency: request.baseCurrency, runBudgetTracker },
    fiscalIntegrityRows: {
      rowsPageSize: profile.settings.rowsPageSize,
      maxChars: maxCharsFor('fiscal_integrity_rows'),
      runBudgetTracker,
    },
    tokenLots: {
      lotsPageSize: profile.settings.lotsPageSize,
      maxChars: maxCharsFor('token_lots'),
      runBudgetTracker,
    },
    holdingDetail: { maxChars: maxCharsFor('holding_detail'), runBudgetTracker },
    accountHoldings: {
      topNHoldings: profile.settings.topNHoldings,
      maxChars: maxCharsFor('account_holdings'),
      runBudgetTracker,
    },
    taxYearComparison: { maxChars: maxCharsFor('tax_year_comparison'), runBudgetTracker },
    derivativesPnl: {
      topNHoldings: profile.settings.topNHoldings,
      maxChars: maxCharsFor('derivatives_pnl'),
      runBudgetTracker,
    },
    custodyLocations: {
      topNHoldings: profile.settings.topNHoldings,
      maxChars: maxCharsFor('custody_locations'),
      runBudgetTracker,
    },
    dataGaps: { maxChars: maxCharsFor('data_gaps'), runBudgetTracker },
    explainMetric: { maxChars: maxCharsFor('explain_metric'), runBudgetTracker },
    scenarioPositionValue: { maxChars: maxCharsFor('scenario_position_value'), runBudgetTracker },
    breakevenPrice: { maxChars: maxCharsFor('breakeven_price'), runBudgetTracker },
    scenarioPortfolioShock: {
      topNHoldings: profile.settings.topNHoldings,
      maxChars: maxCharsFor('scenario_portfolio_shock'),
      runBudgetTracker,
    },
    concentrationRisk: { maxChars: maxCharsFor('concentration_risk'), runBudgetTracker },
    txSearch: {
      rowsPageSize: profile.settings.rowsPageSize,
      maxChars: maxCharsFor('tx_search'),
      runBudgetTracker,
    },
  };
}

/**
 * The one file implementing `IAdvisorPort` — the sole Mastra import zone. An async generator over
 * `Agent.stream(...).fullStream` (the call must be awaited before `.fullStream` is read),
 * delegating each chunk to `applyChunk`'s deliberately non-exhaustive switch (`mastraChunk.ts`) — an
 * unrecognized chunk is dropped silently so a future Mastra minor adding a chunk kind cannot break a
 * run.
 *
 * A fresh `taxAnalyst`/`advisor` `Agent` pair is built per call, because the resolved model chain,
 * tool budgets, safety guardrails, and `RunBudgetTracker` are all per-request facts — `Agent`
 * construction itself does no I/O, so this costs nothing beyond object allocation. The one thing
 * that is *not* rebuilt per call is `Memory` (constructor-injected): it owns the durable
 * `ai-advisor.db` connection and must be shared across every run.
 */
export class MastraAdvisorAdapter implements IAdvisorPort {
  private readonly deps: MastraAdvisorAdapterDeps;

  constructor(deps: MastraAdvisorAdapterDeps) {
    this.deps = deps;
  }

  async *ask(request: AdvisorRequest): AsyncIterable<AdvisorEvent> {
    const runId = randomUUID();
    const threadId = request.threadId ?? randomUUID();
    const startedAt = new Date().toISOString();
    const draft: AdvisorRunReceiptDraft = { runId, threadId, startedAt, toolsCalled: [] };

    const executionProfiles = await readExecutionProfiles(this.deps.userSettingsPort);
    const resolution = await resolveChainForRequest({
      userSettingsPort: this.deps.userSettingsPort,
      cryptographyPort: this.deps.cryptographyPort,
      vaultPort: this.deps.vaultPort,
      executionProfiles,
    });

    if (resolution.kind === 'failed') {
      yield {
        kind: 'failed',
        runId,
        code: resolution.code,
        receipt: freezeReceipt(draft, undefined, new Date().toISOString()),
      };
      return;
    }

    const { entries, executionProfile } = resolution;
    const primaryEntry = entries[0];
    if (primaryEntry === undefined) {
      throw new Error('resolveChainForRequest returned a ready resolution with an empty chain');
    }
    draft.executionProfile = executionProfile.runProfile;
    draft.maxSteps = executionProfile.settings.maxSteps;

    const runBudgetTracker = createRunBudgetTracker(resolveRunBudget(executionProfile));
    const toolConfigs = buildToolConfigs(executionProfile, request, runBudgetTracker);
    const tools = selectExposedTools(
      buildImplementedTools(this.deps.toolUseCases, toolConfigs),
      executionProfile.kind,
    );
    const modelConfig = buildModelChainConfig(entries, this.deps.ollamaBaseURL);
    const primaryModelConfig = modelConfig[0];
    if (primaryModelConfig === undefined) {
      throw new Error('buildModelChainConfig returned an empty configuration');
    }

    const promptInjectionEnabled = executionProfile.settings.promptInjectionEnabled ?? true;
    const moderationEnabled = executionProfile.settings.moderationEnabled ?? true;
    const piiRedactionEnabled =
      executionProfile.settings.piiRedactionEnabled ?? executionProfile.runProfile !== 'local';

    const primaryAuxiliary = toAuxiliarySelection(primaryModelConfig);
    const moderationAuxiliary = resolveModerationSelection(
      entries,
      modelConfig,
      primaryModelConfig,
      primaryEntry,
      executionProfile.settings.moderationModelId,
      this.deps.ollamaBaseURL,
    );

    const taxAnalyst = buildTaxAnalystAgent(tools, modelConfig, executionProfile.kind, {
      promptInjectionEnabled,
      piiRedactionEnabled,
    });
    const advisor = buildAdvisorAgent({
      model: modelConfig,
      memory: this.deps.memory,
      taxAnalyst,
      guardrails: {
        promptInjection: {
          enabled: promptInjectionEnabled,
          model: primaryAuxiliary.model,
          ...(primaryAuxiliary.providerOptions !== undefined
            ? { providerOptions: primaryAuxiliary.providerOptions }
            : {}),
        },
        moderation: {
          enabled: moderationEnabled,
          model: moderationAuxiliary.model,
          ...(moderationAuxiliary.providerOptions !== undefined
            ? { providerOptions: moderationAuxiliary.providerOptions }
            : {}),
        },
      },
    });

    const requestContext = new RequestContext<AdvisorRequestContextValues>([
      ['locale', request.locale],
      ['baseCurrency', request.baseCurrency],
    ]);

    const abortController = new AbortController();
    try {
      const output = await streamWithAdvisor(advisor, request.message, {
        requestContext,
        executionProfile,
        memory: {
          thread: threadId,
          resource: 'local',
          options: {
            lastMessages: executionProfile.settings.lastMessages,
            semanticRecall: false,
            workingMemory: { enabled: false },
          },
        },
        abortSignal: abortController.signal,
      });

      for await (const rawChunk of output.fullStream) {
        if (!isStreamChunkLike(rawChunk)) continue;

        const { events, terminal, diagnostic } = applyChunk(rawChunk, {
          draft,
          resolvedChain: entries,
          primaryEntry,
          now: () => new Date().toISOString(),
        });
        if (diagnostic) {
          bffLogger.warn({ runId, ...diagnostic }, 'Advisor run failed: every provider in the chain failed');
        }
        for (const event of events) {
          yield event;
        }
        if (terminal) {
          return;
        }
      }
    } finally {
      abortController.abort();
    }
  }
}
