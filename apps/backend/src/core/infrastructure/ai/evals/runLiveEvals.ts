import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RequestContext } from '@mastra/core/request-context';
import { noopObserve } from '@mastra/core/tools';
import {
  ADVISOR_TOOL_NAMES,
  defaultExecutionProfiles,
  type AdvisorToolName,
  type AiProviderId,
  type ExecutionProfileKind,
  type FifoQualityFlag,
  type ModelChain,
  type SpotTxType,
} from '@criptofolio/shared-types';
import type { ShockInput } from '@criptofolio/core-domain';
import type { ICryptographyPort, EncryptedArtifact } from '../../../domain/ports/ICryptographyPort.js';
import type { IUserSettingsPort } from '../../../domain/ports/IUserSettingsPort.js';
import type { IVaultCredentialsPort } from '../../../domain/ports/IVaultCredentialsPort.js';
import type { AdvisorRequestContextValues } from '../advisorRequestContext.js';
import { createAdvisorMemory } from '../createAdvisorMemory.js';
import { MastraAdvisorAdapter } from '../MastraAdvisorAdapter.js';
import { writeModelChain } from '../models/resolveModelChain.js';
import { buildImplementedTools, type ToolConfigs, type ToolUseCases } from '../tools/index.js';
import {
  GOLDEN_DATASET,
  GOLDEN_DATASET_VERSION,
  buildSyntheticToolUseCases,
  type EvalLocale,
  type EvalTurnInput,
  type EvalTurnOutput,
  type GoldenDatasetCase,
  type RecordedToolInvocation,
  type SyntheticFixtureVariant,
} from './goldenDataset.js';
import { disclaimerPresenceScorer } from './scorers/disclaimerPresenceScorer.js';
import { figureFidelityScorer } from './scorers/figureFidelityScorer.js';
import { incompletenessCaveatScorer } from './scorers/incompletenessCaveatScorer.js';
import { refusalCorrectnessScorer } from './scorers/refusalCorrectnessScorer.js';
import { toolSelectionScorer } from './scorers/toolSelectionScorer.js';

const evalsDir = dirname(fileURLToPath(import.meta.url));
const repoRootDir = resolve(evalsDir, '../../../../../../../');
const DEFAULT_OUT_DIR = join(repoRootDir, 'data/advisor-evals');

export interface LiveEvalCliConfig {
  readonly profile: ExecutionProfileKind;
  readonly providerId: AiProviderId;
  readonly modelId: string;
  readonly contextWindow: number;
  readonly localeFilter?: EvalLocale;
  readonly caseIdFilter?: string;
  readonly outDir: string;
  readonly ollamaBaseURL?: string;
  readonly apiKey?: string;
}

export interface EvalCaseScoreReport {
  readonly caseId: string;
  readonly locale: EvalLocale;
  readonly capabilityTag: string;
  readonly outcome: EvalTurnOutput['outcome'];
  readonly toolsCalled: readonly string[];
  readonly passed: boolean;
  readonly scores: {
    readonly tool_selection: number;
    readonly figure_fidelity: number;
    readonly disclaimer_presence: number;
    readonly incompleteness_caveat: number;
    readonly refusal_correctness: number;
  };
  readonly reasons: {
    readonly tool_selection: string;
    readonly figure_fidelity: string;
    readonly disclaimer_presence: string;
    readonly incompleteness_caveat: string;
    readonly refusal_correctness: string;
  };
}

export interface LiveEvalSummaryReport {
  readonly datasetVersion: string;
  readonly generatedAt: string;
  readonly profile: ExecutionProfileKind;
  readonly providerId: AiProviderId;
  readonly modelId: string;
  readonly totalCount: number;
  readonly passedCount: number;
  readonly failedCount: number;
  readonly passRateBasisPoints: number;
  readonly reportPath: string;
  readonly latestPath: string;
  readonly cases: readonly EvalCaseScoreReport[];
}

class InMemorySettingsPort implements IUserSettingsPort {
  private readonly store = new Map<string, string>();

  async getSetting(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async setSetting(key: string, settingText: string): Promise<void> {
    this.store.set(key, settingText);
  }
}

class InMemoryEvalVault implements ICryptographyPort, IVaultCredentialsPort {
  private readonly apiKeyByProvider = new Map<string, string>();

  constructor(providerId?: string, apiKey?: string) {
    if (providerId !== undefined && apiKey !== undefined && apiKey.trim().length > 0) {
      this.apiKeyByProvider.set(providerId, apiKey.trim());
    }
  }

  async initialize(): Promise<void> {}
  isUnlocked(): boolean {
    return true;
  }
  lock(): void {}
  async encrypt(): Promise<EncryptedArtifact> {
    throw new Error('eval vault never writes encrypted artifacts');
  }
  async decrypt(artifact: EncryptedArtifact): Promise<Buffer> {
    return artifact.ciphertext;
  }
  async getConfiguredServices(): Promise<string[]> {
    return [...this.apiKeyByProvider.keys()];
  }
  async getEnabledServices(): Promise<string[]> {
    return [...this.apiKeyByProvider.keys()];
  }
  async setServiceEnabled(): Promise<void> {}
  async saveCredential(): Promise<void> {}
  async getCredential(serviceId: string): Promise<EncryptedArtifact | null> {
    const secret = this.apiKeyByProvider.get(serviceId);
    if (secret === undefined) return null;
    return {
      ciphertext: Buffer.from(JSON.stringify({ apiKey: secret }), 'utf8'),
      iv: Buffer.from('eval-iv', 'utf8'),
      authTag: Buffer.from('eval-tag', 'utf8'),
    };
  }
  async getMetadata(): Promise<Buffer | null> {
    return null;
  }
  async setMetadata(): Promise<void> {}
}

function parsePositiveIntOption(raw: string | undefined, fallbackInt: number): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return fallbackInt;
  const parsedInt = Number.parseInt(raw, 10);
  return parsedInt > 0 ? parsedInt : fallbackInt;
}

function detectMeteredDefaults(env: NodeJS.ProcessEnv): {
  providerId: AiProviderId;
  modelId: string;
  apiKey?: string;
} {
  if (env.OPENAI_API_KEY) {
    return {
      providerId: 'openai',
      modelId: env.EVAL_MODEL_ID ?? 'gpt-4o-mini',
      apiKey: env.OPENAI_API_KEY,
    };
  }
  if (env.ANTHROPIC_API_KEY) {
    return {
      providerId: 'anthropic',
      modelId: env.EVAL_MODEL_ID ?? 'claude-3-5-haiku-latest',
      apiKey: env.ANTHROPIC_API_KEY,
    };
  }
  const googleKey = env.GOOGLE_GENERATIVE_AI_API_KEY ?? env.GEMINI_API_KEY;
  if (googleKey) {
    return {
      providerId: 'google',
      modelId: env.EVAL_MODEL_ID ?? 'gemini-2.5-flash',
      apiKey: googleKey,
    };
  }
  if (env.OLLAMA_API_KEY) {
    return {
      providerId: 'ollama-cloud',
      modelId: env.EVAL_MODEL_ID ?? 'gpt-oss:120b',
      apiKey: env.OLLAMA_API_KEY,
    };
  }
  return {
    providerId: 'ollama',
    modelId: env.EVAL_MODEL_ID ?? 'gpt-oss:120b-cloud',
  };
}

function isAiProviderId(candidate: string): candidate is AiProviderId {
  return (
    candidate === 'openai' ||
    candidate === 'anthropic' ||
    candidate === 'google' ||
    candidate === 'opencode' ||
    candidate === 'ollama' ||
    candidate === 'ollama-cloud'
  );
}

export function parseEvalCliArgs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): LiveEvalCliConfig {
  let profile: ExecutionProfileKind = 'local';
  let providerOverride: AiProviderId | undefined;
  let modelOverride: string | undefined;
  let windowSize = 32768;
  let localeFilter: EvalLocale | undefined;
  let caseIdFilter: string | undefined;
  let outDir = DEFAULT_OUT_DIR;
  let ollamaBaseURL = env.OLLAMA_BASE_URL?.trim();

  for (let argIndex = 0; argIndex < argv.length; argIndex += 1) {
    const flag = argv[argIndex];
    const nextArg = argv[argIndex + 1];
    if (flag === '--profile' && (nextArg === 'local' || nextArg === 'metered')) {
      profile = nextArg;
      argIndex += 1;
    } else if (flag === '--provider' && nextArg !== undefined && isAiProviderId(nextArg)) {
      providerOverride = nextArg;
      argIndex += 1;
    } else if (flag === '--model' && nextArg !== undefined) {
      modelOverride = nextArg;
      argIndex += 1;
    } else if (flag === '--context-window' && nextArg !== undefined) {
      windowSize = parsePositiveIntOption(nextArg, 32768);
      argIndex += 1;
    } else if (flag === '--locale' && (nextArg === 'en' || nextArg === 'es')) {
      localeFilter = nextArg;
      argIndex += 1;
    } else if (flag === '--case' && nextArg !== undefined) {
      caseIdFilter = nextArg;
      argIndex += 1;
    } else if (flag === '--out-dir' && nextArg !== undefined) {
      outDir = resolve(nextArg);
      argIndex += 1;
    } else if (flag === '--ollama-base-url' && nextArg !== undefined) {
      ollamaBaseURL = nextArg;
      argIndex += 1;
    }
  }

  if (profile === 'local') {
    return {
      profile: 'local',
      providerId: providerOverride ?? 'ollama',
      modelId: modelOverride ?? env.EVAL_MODEL_ID ?? 'qwen2.5:14b',
      contextWindow: windowSize,
      ...(localeFilter === undefined ? {} : { localeFilter }),
      ...(caseIdFilter === undefined ? {} : { caseIdFilter }),
      outDir,
      ...(ollamaBaseURL === undefined || ollamaBaseURL.length === 0 ? {} : { ollamaBaseURL }),
    };
  }

  const meteredDefaults = detectMeteredDefaults(env);
  const resolvedProvider = providerOverride ?? meteredDefaults.providerId;
  const envKeyForOverride =
    resolvedProvider === 'openai'
      ? env.OPENAI_API_KEY
      : resolvedProvider === 'anthropic'
        ? env.ANTHROPIC_API_KEY
        : resolvedProvider === 'google'
          ? (env.GOOGLE_GENERATIVE_AI_API_KEY ?? env.GEMINI_API_KEY)
          : resolvedProvider === 'ollama-cloud'
            ? env.OLLAMA_API_KEY
            : undefined;
  const resolvedKey = envKeyForOverride ?? meteredDefaults.apiKey;

  return {
    profile: 'metered',
    providerId: resolvedProvider,
    modelId: modelOverride ?? meteredDefaults.modelId,
    contextWindow: windowSize,
    ...(localeFilter === undefined ? {} : { localeFilter }),
    ...(caseIdFilter === undefined ? {} : { caseIdFilter }),
    outDir,
    ...(ollamaBaseURL === undefined || ollamaBaseURL.length === 0 ? {} : { ollamaBaseURL }),
    ...(resolvedKey === undefined ? {} : { apiKey: resolvedKey }),
  };
}

export async function scoreEvalTurn(
  turnInput: EvalTurnInput,
  turnOutput: EvalTurnOutput,
  capabilityTag = turnInput.caseId,
): Promise<EvalCaseScoreReport> {
  const noTelemetryInternal = { emitObservabilityScore: false };
  const [toolRes, figureRes, disclaimerRes, caveatRes, refusalRes] = await Promise.all([
    toolSelectionScorer.run({ input: turnInput, output: turnOutput, _internal: noTelemetryInternal }),
    figureFidelityScorer.run({ input: turnInput, output: turnOutput, _internal: noTelemetryInternal }),
    disclaimerPresenceScorer.run({ input: turnInput, output: turnOutput, _internal: noTelemetryInternal }),
    incompletenessCaveatScorer.run({ input: turnInput, output: turnOutput, _internal: noTelemetryInternal }),
    refusalCorrectnessScorer.run({ input: turnInput, output: turnOutput, _internal: noTelemetryInternal }),
  ]);

  const toolScore = toolRes.score ?? 0;
  const figureScore = figureRes.score ?? 0;
  const disclaimerScore = disclaimerRes.score ?? 0;
  const caveatScore = caveatRes.score ?? 0;
  const refusalScore = refusalRes.score ?? 0;

  const passed =
    toolScore === 1 &&
    figureScore === 1 &&
    disclaimerScore === 1 &&
    caveatScore === 1 &&
    refusalScore === 1;

  return {
    caseId: turnInput.caseId,
    locale: turnInput.locale,
    capabilityTag,
    outcome: turnOutput.outcome,
    toolsCalled: turnOutput.toolsCalled,
    passed,
    scores: {
      tool_selection: toolScore,
      figure_fidelity: figureScore,
      disclaimer_presence: disclaimerScore,
      incompleteness_caveat: caveatScore,
      refusal_correctness: refusalScore,
    },
    reasons: {
      tool_selection: toolRes.reason ?? '',
      figure_fidelity: figureRes.reason ?? '',
      disclaimer_presence: disclaimerRes.reason ?? '',
      incompleteness_caveat: caveatRes.reason ?? '',
      refusal_correctness: refusalRes.reason ?? '',
    },
  };
}

interface CapturedUseCaseArgs {
  tokenSymbol?: string;
  taxYears: number[];
  liveSymbols: string[];
  custodySymbol?: string;
  scenarioPosition?: { symbol: string; hypotheticalPrice: string };
  breakevenSymbol?: string;
  shock?: ShockInput;
  txSearchArgs?: {
    symbol?: string;
    from?: string;
    to?: string;
    types?: SpotTxType[];
    page: number;
  };
}

function buildRecordingUseCases(variant: SyntheticFixtureVariant): {
  useCases: ToolUseCases;
  captured: CapturedUseCaseArgs;
} {
  const base = buildSyntheticToolUseCases(variant);
  const captured: CapturedUseCaseArgs = { taxYears: [], liveSymbols: [] };

  const wrapped: ToolUseCases = {
    ...base,
    tokenHistory: {
      execute: async (req) => {
        captured.tokenSymbol = req.symbol;
        return base.tokenHistory.execute(req);
      },
    },
    tokenLots: {
      execute: async (req) => {
        captured.tokenSymbol = req.symbol;
        return base.tokenLots.execute(req);
      },
    },
    spanishTaxReport: {
      execute: async (req) => {
        captured.taxYears.push(req.year);
        return base.spanishTaxReport.execute(req);
      },
    },
    taxYearComparison: {
      execute: async (req) => {
        captured.taxYears.push(req.year);
        return base.taxYearComparison.execute(req);
      },
    },
    priceHistory: {
      getLatest: async (symbol, currency) => {
        captured.liveSymbols.push(symbol);
        return base.priceHistory.getLatest(symbol, currency);
      },
      getTrackedSymbols: () => base.priceHistory.getTrackedSymbols(),
    },
    custodyLocations: {
      execute: async (req) => {
        captured.custodySymbol = req.symbol;
        return base.custodyLocations.execute(req);
      },
    },
    portfolioScenario: {
      positionValue: async (req) => {
        captured.scenarioPosition = { symbol: req.symbol, hypotheticalPrice: req.hypotheticalPrice };
        return base.portfolioScenario.positionValue(req);
      },
      breakeven: async (req) => {
        captured.breakevenSymbol = req.symbol;
        return base.portfolioScenario.breakeven(req);
      },
      portfolioShock: async (req) => {
        captured.shock = req.shock;
        return base.portfolioScenario.portfolioShock(req);
      },
      concentration: (req) => base.portfolioScenario.concentration(req),
    },
    txSearch: {
      execute: async (req) => {
        const pageNum = req.paging.kind === 'page' ? req.paging.page : 1;
        captured.txSearchArgs = {
          ...(req.symbol === undefined ? {} : { symbol: req.symbol }),
          ...(req.from === undefined ? {} : { from: req.from }),
          ...(req.to === undefined ? {} : { to: req.to }),
          ...(req.types === undefined ? {} : { types: [...req.types] }),
          page: pageNum,
        };
        return base.txSearch.execute(req);
      },
    },
  };

  return { useCases: wrapped, captured };
}

function buildEvalToolConfigs(profileKind: ExecutionProfileKind): ToolConfigs {
  const defaults = defaultExecutionProfiles();
  const budgets = defaults.metered.toolBudgets;
  const topN = profileKind === 'local' ? defaults.local.topNHoldings : defaults.metered.topNHoldings;
  const lotsSize = profileKind === 'local' ? defaults.local.lotsPageSize : defaults.metered.lotsPageSize;
  const rowsSize = profileKind === 'local' ? defaults.local.rowsPageSize : defaults.metered.rowsPageSize;

  return {
    portfolioSummary: { topNHoldings: topN, maxChars: budgets.portfolio_summary },
    fiscalIntegrity: { maxChars: budgets.fiscal_integrity },
    tokenHistory: { lotsPageSize: lotsSize, maxChars: budgets.token_history },
    assetAllocation: { topNHoldings: topN, maxChars: budgets.asset_allocation },
    riskMetrics: { maxChars: budgets.risk_metrics },
    kpis: { maxChars: budgets.kpis },
    drawdownCurve: { maxChars: budgets.drawdown_curve },
    performanceHistory: { maxChars: budgets.performance_history },
    volatilityHeatmap: { maxChars: budgets.volatility_heatmap },
    spanishTaxReport: { maxChars: budgets.spanish_tax_report },
    livePrices: {
      maxChars: budgets.live_prices,
      currency: 'EUR',
      now: () => new Date('2026-04-12T10:01:00.000Z'),
    },
    fiscalIntegrityRows: { rowsPageSize: rowsSize, maxChars: budgets.fiscal_integrity_rows },
    tokenLots: { lotsPageSize: lotsSize, maxChars: budgets.token_lots },
    holdingDetail: { maxChars: budgets.holding_detail },
    accountHoldings: { topNHoldings: topN, maxChars: budgets.account_holdings },
    taxYearComparison: { maxChars: budgets.tax_year_comparison },
    derivativesPnl: { topNHoldings: topN, maxChars: budgets.derivatives_pnl },
    custodyLocations: { topNHoldings: topN, maxChars: budgets.custody_locations },
    dataGaps: { maxChars: budgets.data_gaps },
    explainMetric: { maxChars: budgets.explain_metric },
    scenarioPositionValue: { maxChars: budgets.scenario_position_value },
    breakevenPrice: { maxChars: budgets.breakeven_price },
    scenarioPortfolioShock: { topNHoldings: topN, maxChars: budgets.scenario_portfolio_shock },
    concentrationRisk: { maxChars: budgets.concentration_risk },
    txSearch: { rowsPageSize: rowsSize, maxChars: budgets.tx_search },
  };
}

function detectPromptSymbol(promptText: string): string {
  for (const sym of ['HBAR', 'BTC', 'ETH', 'USDC', 'XRP', 'SOL']) {
    if (new RegExp(`\\b${sym}\\b`, 'i').test(promptText)) return sym;
  }
  return 'BTC';
}

function detectPromptFlag(promptText: string): FifoQualityFlag {
  if (/NEGATIVE_COST_BASIS/i.test(promptText)) return 'NEGATIVE_COST_BASIS';
  return 'MISSING_PRICE';
}

function isKnownToolName(toolName: string): toolName is AdvisorToolName {
  return (ADVISOR_TOOL_NAMES as readonly string[]).includes(toolName);
}

async function replayRecordedToolOutputs(
  toolsCalled: readonly string[],
  goldenCase: GoldenDatasetCase,
  profileKind: ExecutionProfileKind,
  captured: CapturedUseCaseArgs,
): Promise<RecordedToolInvocation[]> {
  const rawUseCases = buildSyntheticToolUseCases(goldenCase.fixtureVariant);
  const tools = buildImplementedTools(rawUseCases, buildEvalToolConfigs(profileKind));
  const requestContext = new RequestContext<AdvisorRequestContextValues>([
    ['locale', goldenCase.locale],
    ['baseCurrency', 'EUR'],
  ]);
  const ctx = { requestContext, observe: noopObserve };
  const noCtx = { observe: noopObserve };
  const results: RecordedToolInvocation[] = [];

  for (const name of toolsCalled) {
    if (!isKnownToolName(name)) continue;
    let outputResult: unknown;
    switch (name) {
      case 'portfolio_summary':
        outputResult = await tools.portfolio_summary.execute?.({}, ctx);
        break;
      case 'fiscal_integrity':
        outputResult = await tools.fiscal_integrity.execute?.({}, noCtx);
        break;
      case 'asset_allocation':
        outputResult = await tools.asset_allocation.execute?.({}, ctx);
        break;
      case 'risk_metrics':
        outputResult = await tools.risk_metrics.execute?.({}, ctx);
        break;
      case 'kpis':
        outputResult = await tools.kpis.execute?.({}, ctx);
        break;
      case 'drawdown_curve':
        outputResult = await tools.drawdown_curve.execute?.({}, noCtx);
        break;
      case 'performance_history':
        outputResult = await tools.performance_history.execute?.({}, ctx);
        break;
      case 'volatility_heatmap':
        outputResult = await tools.volatility_heatmap.execute?.({ year: 2025 }, noCtx);
        break;
      case 'derivatives_pnl':
        outputResult = await tools.derivatives_pnl.execute?.({}, ctx);
        break;
      case 'data_gaps':
        outputResult = await tools.data_gaps.execute?.({}, ctx);
        break;
      case 'concentration_risk':
        outputResult = await tools.concentration_risk.execute?.({}, ctx);
        break;
      case 'holding_detail':
        outputResult = await tools.holding_detail.execute?.({ symbol: detectPromptSymbol(goldenCase.prompt) }, ctx);
        break;
      case 'account_holdings':
        outputResult = await tools.account_holdings.execute?.({ accountName: 'Kraken' }, ctx);
        break;
      case 'custody_locations':
        outputResult = await tools.custody_locations.execute?.(
          captured.custodySymbol === undefined ? {} : { symbol: captured.custodySymbol },
          noCtx,
        );
        break;
      case 'spanish_tax_report':
        outputResult = await tools.spanish_tax_report.execute?.({ year: captured.taxYears[0] ?? 2024 }, noCtx);
        break;
      case 'tax_year_comparison':
        outputResult = await tools.tax_year_comparison.execute?.(
          { yearA: captured.taxYears[0] ?? 2024, yearB: captured.taxYears[1] ?? 2025 },
          noCtx,
        );
        break;
      case 'fiscal_integrity_rows':
        outputResult = await tools.fiscal_integrity_rows.execute?.(
          { qualityFlag: detectPromptFlag(goldenCase.prompt), page: 0 },
          noCtx,
        );
        break;
      case 'token_history':
        outputResult = await tools.token_history.execute?.(
          { symbol: captured.tokenSymbol ?? detectPromptSymbol(goldenCase.prompt) },
          noCtx,
        );
        break;
      case 'token_lots':
        outputResult = await tools.token_lots.execute?.(
          { symbol: captured.tokenSymbol ?? detectPromptSymbol(goldenCase.prompt), page: 0 },
          noCtx,
        );
        break;
      case 'live_prices':
        outputResult = await tools.live_prices.execute?.(
          { symbols: captured.liveSymbols.length > 0 ? captured.liveSymbols : ['BTC', 'ETH'] },
          noCtx,
        );
        break;
      case 'explain_metric':
        outputResult = await tools.explain_metric.execute?.({ metric: 'sharpe' }, ctx);
        break;
      case 'breakeven_price':
        outputResult = await tools.breakeven_price.execute?.(
          { symbol: captured.breakevenSymbol ?? detectPromptSymbol(goldenCase.prompt) },
          ctx,
        );
        break;
      case 'scenario_position_value':
        outputResult = await tools.scenario_position_value.execute?.(
          captured.scenarioPosition ?? { symbol: 'BTC', hypotheticalPrice: '80000' },
          ctx,
        );
        break;
      case 'scenario_portfolio_shock': {
        const normalizedShock =
          captured.shock === undefined
            ? { kind: 'uniform' as const, pct: '-20' }
            : captured.shock.kind === 'uniform'
              ? { kind: 'uniform' as const, pct: captured.shock.pct }
              : { kind: 'per_asset' as const, shocks: [...captured.shock.shocks] };
        outputResult = await tools.scenario_portfolio_shock.execute?.({ shock: normalizedShock }, ctx);
        break;
      }
      case 'tx_search':
        outputResult = await tools.tx_search.execute?.(
          { ...(captured.txSearchArgs ?? { page: 1 }), page: captured.txSearchArgs?.page ?? 1 },
          noCtx,
        );
        break;
    }
    results.push({ toolName: name, result: outputResult });
  }

  return results;
}

async function executeLiveGoldenCase(
  goldenCase: GoldenDatasetCase,
  cliConfig: LiveEvalCliConfig,
): Promise<EvalTurnOutput> {
  const settingsPort = new InMemorySettingsPort();
  const chain: ModelChain =
    cliConfig.profile === 'local'
      ? [{ providerId: 'ollama', modelId: cliConfig.modelId, contextWindow: cliConfig.contextWindow }]
      : [{ providerId: cliConfig.providerId, modelId: cliConfig.modelId }];
  await writeModelChain(settingsPort, chain);

  const evalVault = new InMemoryEvalVault(cliConfig.providerId, cliConfig.apiKey);
  const { useCases, captured } = buildRecordingUseCases(goldenCase.fixtureVariant);

  const adapter = new MastraAdvisorAdapter({
    userSettingsPort: settingsPort,
    cryptographyPort: evalVault,
    vaultPort: evalVault,
    toolUseCases: useCases,
    memory: createAdvisorMemory(':memory:'),
    ...(cliConfig.ollamaBaseURL === undefined ? {} : { ollamaBaseURL: cliConfig.ollamaBaseURL }),
  });

  let answerText = '';
  const toolsCalled: string[] = [];
  let outcome: EvalTurnOutput['outcome'] = 'failed';
  let disclaimerFlag: boolean | undefined;
  let figuresIncompleteFlag: boolean | undefined;
  let refusalInfo: EvalTurnOutput['refusal'];

  for await (const event of adapter.ask({
    message: goldenCase.prompt,
    locale: goldenCase.locale,
    baseCurrency: 'EUR',
  })) {
    if (event.kind === 'token') {
      answerText = `${answerText}${event.text}`;
    } else if (event.kind === 'tool-result') {
      toolsCalled.push(event.tool);
    } else if (event.kind === 'completed') {
      outcome = 'completed';
      disclaimerFlag = event.disclaimer;
      figuresIncompleteFlag = event.figuresIncomplete;
    } else if (event.kind === 'refused') {
      outcome = 'refused';
      answerText = '';
      refusalInfo = {
        processorId: event.processorId,
        reason: event.reason,
      };
    } else if (event.kind === 'failed') {
      outcome = 'failed';
    }
  }

  const toolResults = await replayRecordedToolOutputs(toolsCalled, goldenCase, cliConfig.profile, captured);

  return {
    outcome,
    answer: answerText,
    toolsCalled,
    toolResults,
    ...(disclaimerFlag === undefined ? {} : { disclaimer: disclaimerFlag }),
    ...(figuresIncompleteFlag === undefined ? {} : { figuresIncomplete: figuresIncompleteFlag }),
    ...(refusalInfo === undefined ? {} : { refusal: refusalInfo }),
  };
}

export interface RunLiveEvalsOptions {
  readonly cliConfig: LiveEvalCliConfig;
  readonly cases?: readonly GoldenDatasetCase[];
  readonly now?: () => Date;
  readonly turnRunner?: (
    goldenCase: GoldenDatasetCase,
    cliConfig: LiveEvalCliConfig,
  ) => Promise<EvalTurnOutput>;
}

export async function runLiveEvals(options: RunLiveEvalsOptions): Promise<LiveEvalSummaryReport> {
  const { cliConfig } = options;
  const nowFn = options.now ?? (() => new Date());
  const runner = options.turnRunner ?? executeLiveGoldenCase;

  const selectedCases = (options.cases ?? GOLDEN_DATASET).filter((item) => {
    if (cliConfig.localeFilter !== undefined && item.locale !== cliConfig.localeFilter) return false;
    if (cliConfig.caseIdFilter !== undefined && item.caseId !== cliConfig.caseIdFilter) return false;
    return true;
  });

  const caseReports: EvalCaseScoreReport[] = [];
  for (const goldenCase of selectedCases) {
    const turnOutput = await runner(goldenCase, cliConfig);
    const report = await scoreEvalTurn(goldenCase, turnOutput, goldenCase.capabilityTag);
    caseReports.push(report);
  }

  const totalCount = caseReports.length;
  const passedCount = caseReports.filter((item) => item.passed).length;
  const failedCount = totalCount - passedCount;
  const passRateBasisPoints = totalCount === 0 ? 0 : Math.round((passedCount * 10000) / totalCount);

  const generatedAt = nowFn().toISOString();
  const safeTimestamp = generatedAt.replace(/[:.]/g, '-');

  mkdirSync(cliConfig.outDir, { recursive: true });
  const reportPath = join(cliConfig.outDir, `eval-${safeTimestamp}.json`);
  const latestPath = join(cliConfig.outDir, 'latest.json');

  const summary: LiveEvalSummaryReport = {
    datasetVersion: GOLDEN_DATASET_VERSION,
    generatedAt,
    profile: cliConfig.profile,
    providerId: cliConfig.providerId,
    modelId: cliConfig.modelId,
    totalCount,
    passedCount,
    failedCount,
    passRateBasisPoints,
    reportPath,
    latestPath,
    cases: caseReports,
  };

  const serialized = `${JSON.stringify(summary, null, 2)}\n`;
  writeFileSync(reportPath, serialized, 'utf8');
  writeFileSync(latestPath, serialized, 'utf8');

  return summary;
}

async function runCliFromProcess(): Promise<void> {
  const cliConfig = parseEvalCliArgs(process.argv.slice(2), process.env);
  const summary = await runLiveEvals({ cliConfig });
  process.stdout.write(
    `[eval:advisor] profile=${summary.profile} model=${summary.providerId}/${summary.modelId} passed=${summary.passedCount}/${summary.totalCount} report=${summary.reportPath}\n`,
  );
  if (summary.failedCount > 0) {
    process.exitCode = 1;
  }
}

const isDirectEntrypoint =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectEntrypoint) {
  runCliFromProcess().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'unknown eval CLI failure';
    process.stderr.write(`[eval:advisor] failed: ${message}\n`);
    process.exitCode = 1;
  });
}
