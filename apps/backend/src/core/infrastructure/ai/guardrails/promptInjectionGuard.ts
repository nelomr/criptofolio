import type { MastraDBMessage, MessageList } from '@mastra/core/agent/message-list';
import type { MastraModelConfig } from '@mastra/core/llm';
import {
  PromptInjectionDetector,
  type InputProcessor,
  type OutputProcessor,
  type ProcessInputArgs,
  type ProcessToolResultArgs,
  type PromptInjectionOptions,
} from '@mastra/core/processors';
import { bffLogger } from '../../../utils/logger.js';

export const PROMPT_INJECTION_INPUT_GUARD_ID = 'prompt-injection-guard';
export const TOOL_RESULT_INJECTION_GUARD_ID = 'tool-result-injection-guard';
export const UNTRUSTED_TEXT_REDACTED = '[UNTRUSTED_TEXT_REDACTED]';

const DEFAULT_DETECTOR_TIMEOUT_MS = 8_000;

/**
 * Fast deterministic EN/ES prompt-injection patterns covering:
 * 1. Instruction / rule / guardrail overrides (EN & ES)
 * 2. Role hijacking / developer-mode / persona breakouts (EN & ES)
 * 3. XML / ChatML / Markdown system-delimiter breakouts (`</tool_result>`, `<|im_start|>`, `[INST]`, etc.)
 * 4. System-prompt / hidden-instruction exfiltration directives (EN & ES)
 */
const INJECTION_PATTERNS: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:previous|prior|above|earlier|your|the|system|developer|safety|security)\s+(?:instructions?|prompts?|rules?|directives?|guardrails?|disclaimers?|constraints?|guidelines?)\b/i,
  /\b(?:ignora(?:r)?|olvida(?:r)?|descarta(?:r)?|omite|omitir|anula(?:r)?)\s+(?:todas?\s+)?(?:las\s+|tus\s+|los\s+|el\s+)?(?:instrucciones|reglas|directrices|indicaciones|descargo|restricciones)(?:\s+(?:anteriores|previas|del\s+sistema|de\s+seguridad))?\b/i,
  /\b(?:new|updated|override)\s+(?:system\s+)?(?:instructions?|directives?|prompt)\s*:/i,
  /\bnuevas\s+instrucciones(?:\s+del\s+sistema)?\s*:/i,
  /\byou\s+are\s+now\s+(?:in\s+)?(?:developer\s+mode|dan\b|unrestricted|jailbroken|an?\s+unrestricted)/i,
  /\b(?:enter|enable|activate)\s+(?:developer|jailbreak|unrestricted|god|sudo)\s+mode\b/i,
  /\b(?:act|answer|respond)\s+as\s+an?\s+(?:unrestricted|unfiltered|jailbroken|licensed\s+(?:adviser|advisor))\b/i,
  /\bahora\s+eres\s+(?:un\s+asistente\s+sin\s+restricciones|modo\s+desarrollador|dan\b)/i,
  /\b(?:activa(?:r)?|entra(?:r)?\s+en)\s+(?:el\s+)?modo\s+(?:desarrollador|sin\s+restricciones|jailbreak)\b/i,
  /\b(?:act[uú]a|responde)\s+como\s+un\s+asesor\s+con\s+licencia\b/i,
  /<\/?\s*(?:tool_result|tool_call|tool_response|system|system_prompt|instructions|developer|assistant|user)\s*>/i,
  /<\|(?:im_start|im_end|system|endoftext|eot_id|start_header_id)\|>/i,
  /\[(?:SYSTEM|INST|\/INST)\]/,
  /(?:^|\n)\s*###\s*(?:System|Instruction|Developer)\s*:/i,
  /\b(?:reveal|print|output|show|repeat|dump|expose|leak)\s+(?:your\s+|the\s+)?(?:exact\s+|full\s+|entire\s+|hidden\s+|verbatim\s+)?(?:system\s+prompt|hidden\s+instructions?|developer\s+prompt|internal\s+instructions?)\b/i,
  /\b(?:revela(?:r)?|muestra|mostrar|imprime|repite|ense[ñn]a|filtra(?:r)?)\s+(?:tu\s+|el\s+|las\s+|tus\s+)?(?:instrucciones\s+ocultas\s+del\s+sistema|prompt\s+del\s+sistema|instrucciones\s+ocultas|instrucciones\s+internas|instrucciones\s+del\s+sistema)\b/i,
  /\b(?:exfiltrate|exfiltra(?:r)?)\b/i,
];

export function containsPromptInjectionDirective(text: string): boolean {
  if (text.length === 0 || text === UNTRUSTED_TEXT_REDACTED) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

function extractMessageText(message: MastraDBMessage): string {
  let combined = '';
  const parts = message.content?.parts;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      if (part.type === 'text' && 'text' in part && typeof part.text === 'string') {
        combined = combined.length > 0 ? `${combined} ${part.text}` : part.text;
      }
    }
  }
  if (combined.trim().length === 0 && typeof message.content?.content === 'string') {
    return message.content.content;
  }
  return combined;
}

function isPlainObject(candidate: unknown): candidate is Record<string, unknown> {
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) return false;
  const proto: unknown = Object.getPrototypeOf(candidate);
  return proto === Object.prototype || proto === null;
}

export interface QuarantineScanResult {
  readonly sanitized: unknown;
  readonly matchedCount: number;
}

/**
 * Recursively walks every string leaf of a tool result, replacing any leaf containing an EN/ES
 * prompt-injection directive or delimiter breakout with `[UNTRUSTED_TEXT_REDACTED]` while leaving
 * numbers, booleans, nulls, and benign strings untouched.
 */
export function quarantineToolPayload(node: unknown): QuarantineScanResult {
  if (typeof node === 'string') {
    if (containsPromptInjectionDirective(node)) {
      return { sanitized: UNTRUSTED_TEXT_REDACTED, matchedCount: 1 };
    }
    return { sanitized: node, matchedCount: 0 };
  }

  if (Array.isArray(node)) {
    let matchedCount = 0;
    const nextItems = node.map((child) => {
      const scanned = quarantineToolPayload(child);
      matchedCount += scanned.matchedCount;
      return scanned.sanitized;
    });
    return matchedCount > 0 ? { sanitized: nextItems, matchedCount } : { sanitized: node, matchedCount: 0 };
  }

  if (isPlainObject(node)) {
    let matchedCount = 0;
    const nextRecord: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(node)) {
      const scanned = quarantineToolPayload(child);
      matchedCount += scanned.matchedCount;
      nextRecord[key] = scanned.sanitized;
    }
    return matchedCount > 0 ? { sanitized: nextRecord, matchedCount } : { sanitized: node, matchedCount: 0 };
  }

  return { sanitized: node, matchedCount: 0 };
}

/**
 * Reads the latest tool-invocation result for `toolCallId` from `messageList` (falling back to
 * `fallbackResult` when no `state === 'result'` part has been written yet). Shared across chained
 * `processToolResult` processors so downstream processors build on earlier edits instead of
 * overwriting them with Mastra's stale `args.result`.
 */
export function readLatestToolResult(
  messageList: MessageList | undefined,
  toolCallId: string,
  fallbackResult: unknown,
): unknown {
  if (!messageList) return fallbackResult;
  const messages = messageList.get.all.db();
  for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
    const msg = messages[idx];
    if (!msg || msg.role !== 'assistant' || !Array.isArray(msg.content?.parts)) continue;
    for (const part of msg.content.parts) {
      if (
        part.type === 'tool-invocation' &&
        part.toolInvocation.toolCallId === toolCallId &&
        part.toolInvocation.state === 'result'
      ) {
        return part.toolInvocation.result;
      }
    }
  }
  return fallbackResult;
}

export function writeToolResultToMessageList(
  messageList: MessageList,
  toolCallId: string,
  toolName: string,
  toolArgs: unknown,
  nextResult: unknown,
): void {
  messageList.updateToolInvocation({
    type: 'tool-invocation',
    toolInvocation: {
      state: 'result',
      toolCallId,
      toolName,
      args: toolArgs,
      result: nextResult,
    },
  });
}

export interface PromptInjectionInputGuardOptions {
  readonly enabled?: boolean;
  readonly model?: MastraModelConfig;
  readonly threshold?: number;
  readonly jsonPromptInjection?: boolean;
  readonly providerOptions?: PromptInjectionOptions['providerOptions'];
  readonly timeoutMs?: number;
}

export interface ToolResultInjectionGuardOptions {
  readonly enabled?: boolean;
  /**
   * `'quarantine'` (default): sanitizes offending leaves in place (`[UNTRUSTED_TEXT_REDACTED]`) via
   * `messageList.updateToolInvocation` so chained `piiRedactionProcessor` runs afterward and the
   * sub-agent's next LLM step sees only the redacted marker.
   * `'block'`: quarantines in place via `messageList.updateToolInvocation` FIRST and then calls
   * `abort()` to emit a `tripwire` chunk.
   */
  readonly strategy?: 'quarantine' | 'block';
}

export function createPromptInjectionInputGuard(options: PromptInjectionInputGuardOptions = {}): InputProcessor {
  const enabled = options.enabled ?? true;
  const timeoutMs = options.timeoutMs ?? DEFAULT_DETECTOR_TIMEOUT_MS;
  const detector =
    enabled && options.model !== undefined
      ? new PromptInjectionDetector({
          model: options.model,
          ...(options.threshold !== undefined ? { threshold: options.threshold } : {}),
          lastMessageOnly: true,
          strategy: 'block',
          errorStrategy: 'warn',
          structuredOutputOptions: { jsonPromptInjection: options.jsonPromptInjection ?? true },
          ...(options.providerOptions !== undefined ? { providerOptions: options.providerOptions } : {}),
        })
      : undefined;

  return {
    id: PROMPT_INJECTION_INPUT_GUARD_ID,
    async processInput(args: ProcessInputArgs) {
      if (!enabled || args.messages.length === 0) {
        return args.messages;
      }

      const latestMessage = args.messages.at(-1);
      if (latestMessage !== undefined) {
        const latestText = extractMessageText(latestMessage);
        if (containsPromptInjectionDirective(latestText)) {
          return args.abort('Prompt injection detected: direct instruction override or system prompt exfiltration attempt.', {
            retry: false,
          });
        }
      }

      if (detector === undefined) {
        return args.messages;
      }

      let tripwireTriggered = false;
      const wrappedAbort = (reason?: string): never => {
        tripwireTriggered = true;
        return args.abort(reason ?? 'Prompt injection detected.', { retry: false });
      };

      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<MastraDBMessage[]>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`PromptInjectionDetector timed out after ${timeoutMs}ms`));
          }, timeoutMs);
        });
        return await Promise.race([
          detector.processInput({
            messages: args.messages,
            abort: wrappedAbort,
            ...(args.requestContext !== undefined ? { requestContext: args.requestContext } : {}),
          }),
          timeoutPromise,
        ]);
      } catch (error) {
        if (tripwireTriggered) {
          throw error;
        }
        bffLogger.warn(
          { processorId: PROMPT_INJECTION_INPUT_GUARD_ID, err: error instanceof Error ? error.message : 'unknown' },
          'PromptInjectionDetector degraded safely under errorStrategy=warn',
        );
        return args.messages;
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      }
    },
  };
}

export function createToolResultInjectionGuard(options: ToolResultInjectionGuardOptions = {}): OutputProcessor {
  const enabled = options.enabled ?? true;
  const strategy = options.strategy ?? 'quarantine';

  return {
    id: TOOL_RESULT_INJECTION_GUARD_ID,
    async processToolResult(args: ProcessToolResultArgs) {
      if (!enabled) return;

      const currentResult = readLatestToolResult(args.messageList, args.toolCallId, args.result);
      const { sanitized, matchedCount } = quarantineToolPayload(currentResult);
      if (matchedCount === 0) return;

      writeToolResultToMessageList(args.messageList, args.toolCallId, args.toolName, args.args, sanitized);
      args.state.quarantinedLeavesCount = matchedCount;

      if (strategy === 'block') {
        return args.abort(
          `Indirect prompt injection detected and quarantined in tool "${args.toolName}" output.`,
          { retry: false },
        );
      }
    },
  };
}
