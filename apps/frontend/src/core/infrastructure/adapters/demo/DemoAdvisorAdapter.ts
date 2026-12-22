import {
  classifyExecutionProfile,
  executionProfilesSchema,
  type AdvisorAuditPurgeResponse,
  type AdvisorMonthlyUsage,
  type AdvisorStreamEvent,
  type ExecutionProfiles,
  type ModelChain,
  type ModelChainEntry,
} from '@criptofolio/shared-types'
import type { I18nPort } from '@/core/domain/ports/I18nPort'
import type { IAdvisorPort } from '@/core/domain/ports/IAdvisorPort'
import type { AdvisorAskRequest, AdvisorConfig } from '@/core/domain/models/AdvisorEntities'
import type { DemoSessionState } from './DemoSessionState'
import { DEMO_DEFAULT_MODEL_CHAIN, matchAdvisorScript } from './fixtures/advisorFixtures'

const DEFAULT_CHUNK_DELAY_MS = 12
const TARGET_CHUNK_LENGTH = 36

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) {
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function chunkMarkdown(markdown: string): string[] {
  const chunks: string[] = []
  let cursor = 0

  while (cursor < markdown.length) {
    let end = Math.min(cursor + TARGET_CHUNK_LENGTH, markdown.length)
    if (end < markdown.length) {
      const nextSpace = markdown.indexOf(' ', end)
      const nextNewline = markdown.indexOf('\n', end)
      const boundaryCandidates = [nextSpace, nextNewline].filter(
        (pos) => pos !== -1 && pos - cursor <= TARGET_CHUNK_LENGTH + 16,
      )
      if (boundaryCandidates.length > 0) {
        end = Math.min(...boundaryCandidates) + 1
      }
    }
    chunks.push(markdown.slice(cursor, end))
    cursor = end
  }

  return chunks
}

export class DemoAdvisorAdapter implements IAdvisorPort {
  private readonly state: DemoSessionState
  private readonly i18nPort: I18nPort
  private readonly chunkDelayMs: number
  private runCounter: number

  constructor(
    state: DemoSessionState,
    i18nPort: I18nPort,
    chunkDelayMs: number = DEFAULT_CHUNK_DELAY_MS,
  ) {
    this.state = state
    this.i18nPort = i18nPort
    this.chunkDelayMs = chunkDelayMs
    this.runCounter = 0
  }

  async *ask(request: AdvisorAskRequest, signal: AbortSignal): AsyncIterable<AdvisorStreamEvent> {
    if (signal.aborted) {
      return
    }

    this.runCounter += 1
    const runId = `demo-run-${this.runCounter}`
    const threadId = request.threadId ?? `demo-thread-${this.runCounter}`
    const locale = this.i18nPort.getLocale() || this.state.language
    const script = matchAdvisorScript(request.message, locale)

    const config = this.state.getAdvisorConfig()
    const activeEntry: ModelChainEntry = config.chain[0] ?? DEMO_DEFAULT_MODEL_CHAIN[0]
    const executionProfile = classifyExecutionProfile(activeEntry)
    const profiles = this.state.getExecutionProfiles()

    for (let idx = 0; idx < script.tools.length; idx += 1) {
      if (signal.aborted) return
      const tool = script.tools[idx]
      const callId = `${runId}-call-${idx + 1}`

      yield {
        kind: 'tool-start',
        runId,
        callId,
        tool,
      }

      await abortableDelay(this.chunkDelayMs, signal)
      if (signal.aborted) return

      yield {
        kind: 'tool-result',
        runId,
        callId,
        tool,
      }
    }

    const tokenChunks = chunkMarkdown(script.markdown)
    for (const chunk of tokenChunks) {
      if (signal.aborted) return
      yield {
        kind: 'token',
        runId,
        text: chunk,
      }
      await abortableDelay(this.chunkDelayMs, signal)
    }

    if (signal.aborted) return

    const inputTokens = Math.max(64, Math.ceil(request.message.length / 4) + script.tools.length * 120)
    const outputTokens = Math.max(32, Math.ceil(script.markdown.length / 4))
    this.state.recordAdvisorRunUsage(activeEntry.providerId, inputTokens, outputTokens)

    yield {
      kind: 'done',
      runId,
      threadId,
      providerId: activeEntry.providerId,
      modelId: activeEntry.modelId,
      usage: {
        inputTokens,
        outputTokens,
      },
      toolsCalled: [...script.tools],
      executionProfile,
      stepsUsed: script.tools.length + 1,
      maxSteps: executionProfile === 'local' ? profiles.local.maxSteps : profiles.metered.maxSteps,
      disclaimer: script.disclaimer,
      figuresIncomplete: script.figuresIncomplete,
    }
  }

  async getConfig(): Promise<AdvisorConfig> {
    return this.state.getAdvisorConfig()
  }

  async setModelChain(chain: ModelChain): Promise<void> {
    this.state.setAdvisorModelChain(chain)
  }

  async getExecutionProfiles(): Promise<ExecutionProfiles> {
    return this.state.getExecutionProfiles()
  }

  async setExecutionProfiles(profiles: ExecutionProfiles): Promise<ExecutionProfiles> {
    const checked = executionProfilesSchema.parse(profiles)
    return this.state.setExecutionProfiles(checked)
  }

  async getMonthlyUsage(): Promise<AdvisorMonthlyUsage> {
    return this.state.getAdvisorMonthlyUsage()
  }

  async purgeRuns(): Promise<AdvisorAuditPurgeResponse> {
    return this.state.purgeAdvisorRuns()
  }
}
