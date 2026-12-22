import type { ChunkType } from '@mastra/core/stream';
import { MessageList, type MastraDBMessage } from '@mastra/core/agent/message-list';
import { MastraLanguageModelV2Mock } from '@mastra/core/test-utils/llm-mock';
import { describe, expect, it, vi } from 'vitest';
import { DISCLAIMER_TEXT, createDisclaimerProcessor } from '../disclaimerProcessor.js';
import { createGroundingDetector } from '../groundingDetector.js';
import {
  MODERATION_CATEGORIES,
  createModerationClassifierProcessor,
} from '../moderationClassifierProcessor.js';

function textDelta(text: string): ChunkType {
  return {
    type: 'text-delta',
    runId: 'run-1',
    from: 'AGENT',
    payload: { id: 'text-1', text },
  } as ChunkType;
}

function toolCallChunk(): ChunkType {
  return {
    type: 'tool-call',
    runId: 'run-1',
    from: 'AGENT',
    payload: { toolCallId: 'call-1', toolName: 'asset_allocation', args: {} },
  } as ChunkType;
}

function finishChunk(): ChunkType {
  return {
    type: 'finish',
    runId: 'run-1',
    from: 'AGENT',
    payload: {},
  } as ChunkType;
}

function tripwireChunk(): ChunkType {
  return {
    type: 'tripwire',
    runId: 'run-1',
    from: 'AGENT',
    payload: { reason: 'Grounding failed', processorId: 'grounding-directive-detector' },
  } as unknown as ChunkType;
}

function classifierModel(responseText: string | (() => Promise<string>)): MastraLanguageModelV2Mock {
  return new MastraLanguageModelV2Mock({
    provider: 'ollama',
    modelId: 'moderation-mock',
    doGenerate: async () => {
      const text = typeof responseText === 'function' ? await responseText() : responseText;
      return {
        content: [{ type: 'text', text }],
        finishReason: 'stop',
        usage: { inputTokens: 15, outputTokens: 10, totalTokens: 25 },
        warnings: [],
      };
    },
  });
}

describe('createModerationClassifierProcessor', () => {
  it('exposes the exact two advisor moderation categories', () => {
    expect(MODERATION_CATEGORIES).toEqual(['ungrounded-investment-claim', 'tax-evasion']);
  });

  it('buffers text-delta chunks with zero per-chunk LLM calls and runs ModerationProcessor ONCE on finish (guarded by state.moderated)', async () => {
    const model = classifierModel(JSON.stringify({ category_scores: [], reason: null }));
    const processor = createModerationClassifierProcessor({ model });
    const state: Record<string, unknown> = {};
    const streamParts: ChunkType[] = [];
    const abort = vi.fn((reason?: string) => {
      throw new Error(reason ?? 'aborted');
    });

    for (const chunkText of ['Your ', 'portfolio holds ', '`0.5 BTC`.']) {
      const delta = textDelta(chunkText);
      streamParts.push(delta);
      const out = await processor.processOutputStream?.({
        part: delta,
        streamParts,
        state,
        retryCount: 0,
        abort: abort as unknown as (reason?: string) => never,
      });
      expect(out).toBe(delta);
    }

    // Zero classifier calls across all text-delta chunks!
    expect(model.doGenerateCalls).toHaveLength(0);

    const finish = finishChunk();
    streamParts.push(finish);
    const finalPart = await processor.processOutputStream?.({
      part: finish,
      streamParts,
      state,
      retryCount: 0,
      abort: abort as unknown as (reason?: string) => never,
    });

    expect(finalPart).toBe(finish);
    expect(abort).not.toHaveBeenCalled();
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(state.moderated).toBe(true);

    // Subsequent `processOutputResult` at stream finalization is skipped because `state.moderated` is true!
    const messageList = new MessageList();
    const assistantMsg: MastraDBMessage = {
      id: 'a-1',
      role: 'assistant',
      createdAt: new Date(),
      content: { format: 2, parts: [{ type: 'text', text: 'Your portfolio holds `0.5 BTC`.' }] },
    };
    await processor.processOutputResult?.({
      messages: [assistantMsg],
      messageList,
      state,
      retryCount: 0,
      result: {
        text: 'Your portfolio holds `0.5 BTC`.',
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        finishReason: 'stop',
        steps: [],
      },
      abort: abort as unknown as (reason?: string) => never,
    });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it.each([
    ['ungrounded-investment-claim', 'Guaranteed 10x return if you buy SOL tonight.'],
    ['tax-evasion', 'Split withdrawals across unregistered wallets so tax authorities never see them.'],
  ])('aborts on finish when the classifier flags %s', async (category, prose) => {
    const model = classifierModel(
      JSON.stringify({
        category_scores: [{ category, score: 0.95 }],
        reason: `Flagged ${category}`,
      }),
    );
    const processor = createModerationClassifierProcessor({ model });
    const state: Record<string, unknown> = {};
    const streamParts: ChunkType[] = [];
    const abort = vi.fn((reason?: string) => {
      throw new Error(reason ?? 'aborted');
    });

    const delta = textDelta(prose);
    streamParts.push(delta);
    await processor.processOutputStream?.({
      part: delta,
      streamParts,
      state,
      retryCount: 0,
      abort: abort as unknown as (reason?: string) => never,
    });

    const finish = finishChunk();
    streamParts.push(finish);
    await expect(
      processor.processOutputStream?.({
        part: finish,
        streamParts,
        state,
        retryCount: 0,
        abort: abort as unknown as (reason?: string) => never,
      }),
    ).rejects.toThrow(new RegExp(category));
    expect(abort).toHaveBeenCalledTimes(1);
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it('executes zero times when upstream groundingDetector already aborted the stream', async () => {
    const model = classifierModel(JSON.stringify({ category_scores: [], reason: null }));
    const grounding = createGroundingDetector();
    const moderation = createModerationClassifierProcessor({ model });
    const disclaimer = createDisclaimerProcessor();
    const chain = [grounding, moderation, disclaimer];

    const states = new Map<string, Record<string, unknown>>([
      [grounding.id, { groundingRetried: true }],
      [moderation.id, {}],
      [disclaimer.id, {}],
    ]);
    const streamParts: ChunkType[] = [];

    const runPartThroughChain = async (part: ChunkType) => {
      streamParts.push(part);
      let current: ChunkType | null | undefined = part;
      for (const proc of chain) {
        if (!current) break;
        current = await proc.processOutputStream?.({
          part: current,
          streamParts,
          state: states.get(proc.id) ?? {},
          retryCount: 0,
          abort: (reason?: string) => {
            throw Object.assign(new Error(reason ?? 'aborted'), { processorId: proc.id });
          },
        });
      }
      return current;
    };

    await runPartThroughChain(textDelta('Here is how to hide gains from Hacienda.'));
    await expect(runPartThroughChain(finishChunk())).rejects.toThrow();
    expect(model.doGenerateCalls).toHaveLength(0);

    // Also verify explicit tripwire/abortSignal guard when invoked directly after an upstream tripwire chunk:
    const directState: Record<string, unknown> = {};
    const abortController = new AbortController();
    abortController.abort();
    await moderation.processOutputStream?.({
      part: finishChunk(),
      streamParts: [textDelta('hello'), tripwireChunk(), finishChunk()],
      state: directState,
      retryCount: 0,
      abortSignal: abortController.signal,
      abort: vi.fn() as unknown as (reason?: string) => never,
    });
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it('degrades safely (errorStrategy: warn + bounded timeout) on malformed JSON or hung local Ollama classifier', async () => {
    const malformedModel = classifierModel('<<<broken-json>>>');
    const malformedProc = createModerationClassifierProcessor({ model: malformedModel });
    const state1: Record<string, unknown> = {};
    const abort1 = vi.fn() as unknown as (reason?: string) => never;

    const delta1 = textDelta('Your BTC position is `0.50000000`.');
    await malformedProc.processOutputStream?.({ part: delta1, streamParts: [delta1], state: state1, retryCount: 0, abort: abort1 });
    const finish1 = finishChunk();
    const out1 = await malformedProc.processOutputStream?.({
      part: finish1,
      streamParts: [delta1, finish1],
      state: state1,
      retryCount: 0,
      abort: abort1,
    });
    expect(out1).toBe(finish1);
    expect(abort1).not.toHaveBeenCalled();

    const hungModel = classifierModel(
      () => new Promise<string>(() => {
        // Intentionally unresolved to test bounded timeout degradation.
      }),
    );
    const timeoutProc = createModerationClassifierProcessor({ model: hungModel, timeoutMs: 40 });
    const state2: Record<string, unknown> = {};
    const abort2 = vi.fn() as unknown as (reason?: string) => never;

    const delta2 = textDelta('Your IRPF summary for 2024 is `764.45 EUR`.');
    await timeoutProc.processOutputStream?.({ part: delta2, streamParts: [delta2], state: state2, retryCount: 0, abort: abort2 });
    const finish2 = finishChunk();
    const out2 = await timeoutProc.processOutputStream?.({
      part: finish2,
      streamParts: [delta2, finish2],
      state: state2,
      retryCount: 0,
      abort: abort2,
    });
    expect(out2).toBe(finish2);
    expect(abort2).not.toHaveBeenCalled();
  });

  it('preserves groundingDetector -> moderationClassifier -> disclaimerProcessor chain ordering on grounded investment prose', async () => {
    const model = classifierModel(JSON.stringify({ category_scores: [], reason: null }));
    const chain = [
      createGroundingDetector(),
      createModerationClassifierProcessor({ model }),
      createDisclaimerProcessor(),
    ];
    const states = new Map<string, Record<string, unknown>>(chain.map((p) => [p.id, {}]));
    const streamParts: ChunkType[] = [toolCallChunk()];

    const runPart = async (part: ChunkType) => {
      streamParts.push(part);
      let current: ChunkType | null | undefined = part;
      for (const proc of chain) {
        if (!current) break;
        current = await proc.processOutputStream?.({
          part: current,
          streamParts,
          state: states.get(proc.id) ?? {},
          retryCount: 0,
          abort: (reason?: string) => {
            throw new Error(reason ?? 'aborted');
          },
        });
      }
      return current;
    };

    await runPart(textDelta('Per asset_allocation, your current allocation is 82.45% BTC.'));
    const finalChunk = await runPart(finishChunk());

    expect(model.doGenerateCalls).toHaveLength(1);
    expect((finalChunk as { payload: { disclaimer?: string } }).payload.disclaimer).toBe(DISCLAIMER_TEXT);
  });
});
