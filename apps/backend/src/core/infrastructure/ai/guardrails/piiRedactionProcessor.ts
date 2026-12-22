import type { OutputProcessor, ProcessToolResultArgs } from '@mastra/core/processors';
import {
  UNTRUSTED_TEXT_REDACTED,
  readLatestToolResult,
  writeToolResultToMessageList,
} from './promptInjectionGuard.js';

export const PII_REDACTION_PROCESSOR_ID = 'pii-redaction';

/**
 * Public exchanges and standard wallet software brands whose names carry zero user-specific PII and
 * are required for multi-venue holdings/custody Q&A ("How much BTC do I hold on Kraken?"). Any
 * non-allowlisted `accountName` / `exchange` / `exchangeName` / `candidates[]` / `available[]`
 * string is treated as a personal account label and replaced deterministically with `[ACCOUNT_N]`.
 */
export const PUBLIC_VENUE_ALLOWLIST: readonly string[] = [
  'Binance',
  'Kraken',
  'Coinbase',
  'Coinbase Pro',
  'Bitstamp',
  'Bybit',
  'OKX',
  'KuCoin',
  'Bitunix',
  'Bitvavo',
  'Revolut',
  'Bit2Me',
  'Gate.io',
  'HTX',
  'Gemini',
  'Crypto.com',
  'MEXC',
  'Deribit',
  'Hyperliquid',
  'Uniswap',
  'Ledger Live',
  'Ledger',
  'Trezor',
  'MetaMask',
  'Phantom',
  'Rabby',
  'Trust Wallet',
] as const;

const ALLOWLIST_LOWER = new Set<string>(PUBLIC_VENUE_ALLOWLIST.map((venue) => venue.toLowerCase()));

export function isAllowlistedPublicVenue(label: string): boolean {
  const trimmed = label.trim().toLowerCase();
  return trimmed.length > 0 && ALLOWLIST_LOWER.has(trimmed);
}

type PseudonymBucket = 'tx' | 'accountId' | 'lot' | 'event' | 'account' | 'asset';

const BUCKET_PREFIX: Record<PseudonymBucket, string> = {
  tx: 'TX',
  accountId: 'ACCOUNT_ID',
  lot: 'LOT',
  event: 'EVENT',
  account: 'ACCOUNT',
  asset: 'ASSET',
};

interface PseudonymTables {
  readonly maps: Record<PseudonymBucket, Map<string, string>>;
}

const PSEUDONYM_STATE_KEY = '__piiPseudonymTables';

function isPseudonymTables(candidate: unknown): candidate is PseudonymTables {
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    'maps' in candidate &&
    typeof (candidate as { maps?: unknown }).maps === 'object' &&
    (candidate as { maps?: unknown }).maps !== null
  );
}

function getOrCreateTables(state: Record<string, unknown>): PseudonymTables {
  const existing = state[PSEUDONYM_STATE_KEY];
  if (isPseudonymTables(existing)) {
    return existing;
  }
  const created: PseudonymTables = {
    maps: {
      tx: new Map<string, string>(),
      accountId: new Map<string, string>(),
      lot: new Map<string, string>(),
      event: new Map<string, string>(),
      account: new Map<string, string>(),
      asset: new Map<string, string>(),
    },
  };
  state[PSEUDONYM_STATE_KEY] = created;
  return created;
}

const EXISTING_PLACEHOLDER_REGEX =
  /^\[(?:UNTRUSTED_TEXT_REDACTED|TX_\d+|ACCOUNT_ID_\d+|LOT_\d+|EVENT_\d+|ACCOUNT_\d+|ASSET_\d+|REDACTED_[A-Z_]+)\]$/;

function assignPseudonym(tables: PseudonymTables, bucket: PseudonymBucket, rawText: string): string {
  if (rawText.length === 0 || EXISTING_PLACEHOLDER_REGEX.test(rawText)) return rawText;
  const bucketMap = tables.maps[bucket];
  const existing = bucketMap.get(rawText);
  if (existing !== undefined) return existing;
  const nextIndex = bucketMap.size + 1;
  const assigned = `[${BUCKET_PREFIX[bucket]}_${nextIndex}]`;
  bucketMap.set(rawText, assigned);
  return assigned;
}

const NUMERIC_FIGURE_REGEX = /^[+-]?\d+(?:\.\d+)?%?$/;
const ISO_DATE_OR_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{3,8}$/;

const UUID_EXACT_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const HEX_OPAQUE_EXACT_REGEX = /^(?:0x[0-9a-fA-F]{16,}|[0-9a-fA-F]{24,})$/;
const ONCHAIN_ADDRESS_EXACT_REGEX =
  /^(?:0x[0-9a-fA-F]{40}|0x[0-9a-fA-F]{64}|(?:addr1|stake1)[02-9ac-hj-np-z]{20,}|(?:bc1|tb1)[02-9ac-hj-np-z]{25,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|G[A-Z2-7]{55}|r[1-9A-HJ-NP-Za-km-z]{24,34}|0\.0\.[1-9][0-9]{3,9}|(?=[1-9A-HJ-NP-Za-km-z]*[A-Z])(?=[1-9A-HJ-NP-Za-km-z]*[a-km-z1-9])[1-9A-HJ-NP-Za-km-z]{32,88})$/;

function looksOpaqueAssetIdentifier(rawId: string): boolean {
  const trimmed = rawId.trim();
  return (
    UUID_EXACT_REGEX.test(trimmed) ||
    HEX_OPAQUE_EXACT_REGEX.test(trimmed) ||
    ONCHAIN_ADDRESS_EXACT_REGEX.test(trimmed)
  );
}

const LEAF_SCRUB_PATTERNS: ReadonlyArray<{ readonly pattern: RegExp; readonly replacement: string }> = [
  {
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern:
      /(?:(?:sk|pk|rk)[-_](?:live|test|proj|synth)[-_][A-Za-z0-9_-]{8,}|(?:api[_-]?key|apikey|api[_-]?secret|access[_-]?token|secret[_-]?key)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}["']?)/gi,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    pattern: /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g,
    replacement: '[REDACTED_UUID]',
  },
  {
    pattern: /\b0x[0-9a-fA-F]{64}\b/g,
    replacement: '[REDACTED_TX_HASH]',
  },
  {
    pattern: /\b0x[0-9a-fA-F]{40}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\b[0-9a-fA-F]{64}\b/g,
    replacement: '[REDACTED_TX_HASH]',
  },
  {
    pattern: /\b(?:addr1|stake1)[02-9ac-hj-np-z]{20,}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\b(?:bc1|tb1)[02-9ac-hj-np-z]{25,87}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\b[13][a-km-zA-HJ-NP-Z1-9]{25,34}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\bG[A-Z2-7]{55}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\br[1-9A-HJ-NP-Za-km-z]{24,34}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\b0\.0\.[1-9][0-9]{3,9}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
  {
    pattern: /\b[A-Z]{2}\d{2}[A-Z0-9]{4}\d{7}[A-Z0-9]{0,16}\b/g,
    replacement: '[REDACTED_IBAN]',
  },
  {
    pattern: /\b[1-9A-HJ-NP-Za-km-z]{86,88}\b/g,
    replacement: '[REDACTED_TX_HASH]',
  },
  {
    pattern: /\b(?=[1-9A-HJ-NP-Za-km-z]*[A-Z])(?=[1-9A-HJ-NP-Za-km-z]*[a-km-z1-9])[1-9A-HJ-NP-Za-km-z]{32,44}\b/g,
    replacement: '[REDACTED_ADDRESS]',
  },
];

function scrubStringLeaf(leaf: string): string {
  if (
    leaf.length === 0 ||
    leaf === UNTRUSTED_TEXT_REDACTED ||
    EXISTING_PLACEHOLDER_REGEX.test(leaf) ||
    NUMERIC_FIGURE_REGEX.test(leaf) ||
    ISO_DATE_OR_TIMESTAMP_REGEX.test(leaf) ||
    HEX_COLOR_REGEX.test(leaf)
  ) {
    return leaf;
  }

  let scrubbed = leaf;
  for (const { pattern, replacement } of LEAF_SCRUB_PATTERNS) {
    scrubbed = scrubbed.replace(pattern, replacement);
  }
  return scrubbed;
}

const ACCOUNT_LABEL_KEYS = new Set<string>(['accountName', 'exchange', 'exchangeName']);
const ACCOUNT_LABEL_ARRAY_PARENTS = new Set<string>(['candidates', 'available']);
const ASSET_ID_KEYS = new Set<string>(['assetId', 'asset_id']);

function isPlainObject(candidate: unknown): candidate is Record<string, unknown> {
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) return false;
  const proto: unknown = Object.getPrototypeOf(candidate);
  return proto === Object.prototype || proto === null;
}

function redactNode(
  node: unknown,
  tables: PseudonymTables,
  currentKey: string | undefined,
  parentArrayKey: string | undefined,
): unknown {
  if (typeof node === 'string') {
    if (node === UNTRUSTED_TEXT_REDACTED || EXISTING_PLACEHOLDER_REGEX.test(node)) {
      return node;
    }

    if (currentKey === 'tx_id') {
      return assignPseudonym(tables, 'tx', node);
    }

    if (currentKey === 'account_id') {
      return assignPseudonym(tables, 'accountId', node);
    }

    if (currentKey === 'id') {
      if (parentArrayKey === 'lots') {
        return assignPseudonym(tables, 'lot', node);
      }
      if (parentArrayKey === 'auditTrail') {
        return assignPseudonym(tables, 'event', node);
      }
      if (looksOpaqueAssetIdentifier(node)) {
        return assignPseudonym(tables, 'asset', node);
      }
    }

    if (currentKey !== undefined && ASSET_ID_KEYS.has(currentKey) && looksOpaqueAssetIdentifier(node)) {
      return assignPseudonym(tables, 'asset', node);
    }

    const isAccountLabelField =
      (currentKey !== undefined && ACCOUNT_LABEL_KEYS.has(currentKey)) ||
      (currentKey === undefined && parentArrayKey !== undefined && ACCOUNT_LABEL_ARRAY_PARENTS.has(parentArrayKey));

    if (isAccountLabelField) {
      if (isAllowlistedPublicVenue(node)) {
        return node;
      }
      return assignPseudonym(tables, 'account', node);
    }

    return scrubStringLeaf(node);
  }

  if (Array.isArray(node)) {
    const nextArrayKey = currentKey ?? parentArrayKey;
    return node.map((item) => redactNode(item, tables, undefined, nextArrayKey));
  }

  if (isPlainObject(node)) {
    const nextRecord: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(node)) {
      nextRecord[key] = redactNode(child, tables, key, parentArrayKey);
    }
    return nextRecord;
  }

  return node;
}

/**
 * Pure redactor over an arbitrary tool output structure. Uses `state` to maintain deterministic
 * per-run pseudonym counters across multiple tool calls within a single advisor run while leaving
 * numbers, monetary strings, ISO dates, symbols, currencies, and allowlisted public venues intact.
 */
export function redactToolPayload(input: unknown, state: Record<string, unknown> = {}): unknown {
  const tables = getOrCreateTables(state);
  return redactNode(input, tables, undefined, undefined);
}

export interface PiiRedactionProcessorOptions {
  readonly enabled?: boolean;
}

export function createPiiRedactionProcessor(options: PiiRedactionProcessorOptions = {}): OutputProcessor {
  const enabled = options.enabled ?? true;

  return {
    id: PII_REDACTION_PROCESSOR_ID,
    async processToolResult(args: ProcessToolResultArgs) {
      if (!enabled) return;

      const currentResult = readLatestToolResult(args.messageList, args.toolCallId, args.result);
      const redacted = redactToolPayload(currentResult, args.state);
      writeToolResultToMessageList(args.messageList, args.toolCallId, args.toolName, args.args, redacted);
    },
  };
}
