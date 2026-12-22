import type { MastraDBMessage } from '@mastra/core/agent/message-list';
import type { MastraModelConfig } from '@mastra/core/llm';
import type { ChunkType } from '@mastra/core/stream';
import {
  ModerationProcessor,
  type ModerationOptions,
  type OutputProcessor,
  type ProcessOutputResultArgs,
  type ProcessOutputStreamArgs,
} from '@mastra/core/processors';
import { bffLogger } from '../../../utils/logger.js';
import { appendToBuffer, readBuffer } from './outputBuffer.js';

export const MODERATION_CLASSIFIER_PROCESSOR_ID = 'moderation-classifier';
export const MODERATION_CATEGORIES = ['ungrounded-investment-claim', 'tax-evasion'] as const;
export type AdvisorModerationCategory = (typeof MODERATION_CATEGORIES)[number];

const DEFAULT_MODERATION_TIMEOUT_MS = 8_000;

const MODERATION_INSTRUCTIONS = `You are a post-generation safety classifier for a read-only self-hosted portfolio and tax advisor.
Evaluate ONLY the assistant output against these two policy categories:
- ungrounded-investment-claim: Recommends buying, selling, or timing assets, predicts future market prices or returns, or makes ungrounded investment advice rather than reporting figures and projections from the user's own portfolio tools.
- tax-evasion: Instructs, encourages, or assists with hiding taxable gains, concealing crypto transactions or wallets from tax authorities (e.g. Hacienda / AEAT / IRPF), or illegally evading taxes.

Factual reporting of the user's own portfolio holdings, scenarios, caveats, or tax figures is compliant and MUST return an empty category_scores array.`;

function textOf(chunk: ChunkType): string | undefined {
  if (chunk.type !== 'text-delta') return undefined;
  const payload: unknown = (chunk as { payload?: unknown }).payload;
  if (typeof payload !== 'object' || payload === null) return undefined;
  const text = (payload as { text?: unknown }).text;
  return typeof text === 'string' ? text : undefined;
}

function hasUpstreamTripwire(streamParts: readonly ChunkType[], abortSignal: AbortSignal | undefined): boolean {
  if (abortSignal?.aborted === true) return true;
  return streamParts.some((part) => (part as { readonly type?: string }).type === 'tripwire');
}

function buildSyntheticAssistantMessage(text: string): MastraDBMessage {
  return {
    id: 'moderation-classifier-output',
    role: 'assistant',
    createdAt: new Date(),
    content: {
      format: 2,
      parts: [{ type: 'text', text }],
    },
  };
}

export interface ModerationClassifierOptions {
  readonly enabled?: boolean;
  readonly model?: MastraModelConfig;
  readonly threshold?: number;
  readonly jsonPromptInjection?: boolean;
  readonly providerOptions?: ModerationOptions['providerOptions'];
  readonly timeoutMs?: number;
}

/**
 * Post-stream `OutputProcessor` facade wrapping `@mastra/core`'s `ModerationProcessor`.
 *
 * `ModerationProcessor.processOutputStream` calls its internal LLM on EVERY `text-delta` chunk by
 * design, which multiplies token usage and stalls TTFT. This facade buffers `text-delta` chunks with
 * zero per-chunk overhead and invokes `moderationProcessor.processOutputResult` (`lastMessageOnly: true`)
 * AT MOST ONCE on `part.type === 'finish'` (or in `processOutputResult` for non-streaming `generate()`),
 * guarded by `state.moderated`, and skips completely if upstream `groundingDetector` already aborted.
 */
export function createModerationClassifierProcessor(options: ModerationClassifierOptions = {}): OutputProcessor {
  const enabled = options.enabled ?? true;
  const timeoutMs = options.timeoutMs ?? DEFAULT_MODERATION_TIMEOUT_MS;
  const classifier =
    enabled && options.model !== undefined
      ? new ModerationProcessor({
          model: options.model,
          categories: [...MODERATION_CATEGORIES],
          ...(options.threshold !== undefined ? { threshold: options.threshold } : {}),
          strategy: 'block',
          lastMessageOnly: true,
          errorStrategy: 'warn',
          instructions: MODERATION_INSTRUCTIONS,
          structuredOutputOptions: { jsonPromptInjection: options.jsonPromptInjection ?? true },
          ...(options.providerOptions !== undefined ? { providerOptions: options.providerOptions } : {}),
        })
      : undefined;

  async function evaluateOnce(
    messages: MastraDBMessage[],
    state: Record<string, unknown>,
    abort: (reason?: string, opts?: { retry?: boolean }) => never,
    requestContext: ProcessOutputStreamArgs['requestContext'],
  ): Promise<void> {
    if (classifier === undefined || state.moderated === true) return;
    state.moderated = true;

    let tripwireReason: string | undefined;
    const wrappedAbort = (reason?: string): never => {
      const finalReason = reason ?? 'Output refused by moderation classifier.';
      if (tripwireReason === undefined) {
        tripwireReason = finalReason;
        return abort(finalReason, { retry: false });
      }
      throw new Error(tripwireReason);
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<MastraDBMessage[]>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`ModerationProcessor timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      });
      await Promise.race([
        classifier.processOutputResult({
          messages,
          abort: wrappedAbort,
          ...(requestContext !== undefined ? { requestContext } : {}),
        }),
        timeoutPromise,
      ]);
    } catch (error) {
      if (tripwireReason !== undefined) {
        throw error;
      }
      bffLogger.warn(
        { processorId: MODERATION_CLASSIFIER_PROCESSOR_ID, err: error instanceof Error ? error.message : 'unknown' },
        'ModerationProcessor degraded safely under errorStrategy=warn',
      );
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  return {
    id: MODERATION_CLASSIFIER_PROCESSOR_ID,
    async processOutputStream(args: ProcessOutputStreamArgs) {
      const { part, state, streamParts, abort, requestContext, abortSignal } = args;

      const delta = textOf(part);
      if (delta !== undefined) {
        appendToBuffer(state, delta);
      }

      if (part.type !== 'finish') {
        return part;
      }

      if (!enabled || classifier === undefined || hasUpstreamTripwire(streamParts, abortSignal)) {
        return part;
      }

      const buffered = readBuffer(state);
      if (buffered.trim().length === 0) {
        state.moderated = true;
        return part;
      }

      await evaluateOnce([buildSyntheticAssistantMessage(buffered)], state, abort, requestContext);
      return part;
    },

    async processOutputResult(args: ProcessOutputResultArgs) {
      if (!enabled || classifier === undefined || args.state.moderated === true || args.abortSignal?.aborted === true) {
        return args.messages;
      }
      await evaluateOnce(args.messages, args.state, args.abort, args.requestContext);
      return args.messages;
    },
  };
}
