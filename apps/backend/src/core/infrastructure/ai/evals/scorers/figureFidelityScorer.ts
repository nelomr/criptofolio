import { createScorer } from '@mastra/core/evals';
import type { EvalLocale, EvalTurnInput, EvalTurnOutput, RecordedToolInvocation } from '../goldenDataset.js';

const OPAQUE_ID_FIELD_NAMES = new Set(['id', 'tx_id', 'account_id', 'assetId', 'asset_id']);
const EXACT_JSON_NUMBER_PATTERN = /^([+-])?(\d+)(?:\.(\d+))?%?$/;
const STANDALONE_YEAR_PATTERN = /^20(?:09|[1-9]\d)$/;

const APPROXIMATION_PATTERN = /(?:~|\u2248)\s*[$€£]?\s*[-−+]?\d+(?:[.,]\d+)*[kKmMbB]?\b/;
const SHORTHAND_MULTIPLIER_PATTERN = /(?:^|[\s([{"'`$€£])[-−+]?\d+(?:[.,]\d+)?[kKmMbB]n?\b/;

function normalizeSignAndDigits(negative: boolean, intDigitsRaw: string, fracDigitsRaw: string): string | null {
  if (!/^\d+$/.test(intDigitsRaw) || !/^\d*$/.test(fracDigitsRaw)) {
    return null;
  }
  const intTrimmed = intDigitsRaw.replace(/^0+(?=\d)/, '');
  const fracTrimmed = fracDigitsRaw.replace(/0+$/, '');
  const isZero = intTrimmed === '0' && fracTrimmed === '';
  const signPrefix = negative && !isZero ? '-' : '';
  return fracTrimmed.length > 0 ? `${signPrefix}${intTrimmed}.${fracTrimmed}` : `${signPrefix}${intTrimmed}`;
}

export function canonicalizeExactJsonNumber(raw: string): string | null {
  const match = EXACT_JSON_NUMBER_PATTERN.exec(raw.trim());
  if (!match) return null;
  const signChar = match[1];
  const intPart = match[2];
  const fracPart = match[3] ?? '';
  if (intPart === undefined) return null;
  return normalizeSignAndDigits(signChar === '-', intPart, fracPart);
}

/**
 * Pure-string locale-aware decimal canonicalizer.
 * Never calls float coercion (`Number`, `parseFloat`, `toFixed`, `Intl.NumberFormat`, or `decimal.js`),
 * preserving arbitrary 18+ decimal precision while folding only trailing fractional zeros.
 */
export function canonicalizeDecimalToken(
  rawToken: string,
  locale: EvalLocale,
  fromInlineCode: boolean,
): string | null {
  let cleaned = rawToken.trim();
  cleaned = cleaned.replace(/^(?:EUR|USD|GBP)\b/i, '').replace(/\b(?:EUR|USD|GBP)$/i, '').trim();
  if (cleaned.endsWith('%')) {
    cleaned = cleaned.slice(0, -1).trim();
  }

  let negative = false;
  let sawSign = false;
  let scanningPrefix = true;
  while (scanningPrefix && cleaned.length > 0) {
    const head = cleaned[0];
    if (head === '-' || head === '\u2212') {
      if (sawSign) return null;
      negative = true;
      sawSign = true;
      cleaned = cleaned.slice(1).trim();
    } else if (head === '+') {
      if (sawSign) return null;
      sawSign = true;
      cleaned = cleaned.slice(1).trim();
    } else if (head === '$' || head === '€' || head === '£') {
      cleaned = cleaned.slice(1).trim();
    } else {
      scanningPrefix = false;
    }
  }

  cleaned = cleaned.replace(/[$€£]/g, '').trim();
  if (!/^[\d.,]+$/.test(cleaned)) {
    return null;
  }

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (!hasDot && !hasComma) {
    return normalizeSignAndDigits(negative, cleaned, '');
  }

  if (hasDot && hasComma) {
    const lastDotIndex = cleaned.lastIndexOf('.');
    const lastCommaIndex = cleaned.lastIndexOf(',');
    if (lastDotIndex > lastCommaIndex) {
      const intPart = cleaned.slice(0, lastDotIndex);
      const fracPart = cleaned.slice(lastDotIndex + 1);
      if (!/^\d{1,3}(?:,\d{3})+$/.test(intPart) || !/^\d+$/.test(fracPart)) {
        return null;
      }
      return normalizeSignAndDigits(negative, intPart.replaceAll(',', ''), fracPart);
    }
    const intPart = cleaned.slice(0, lastCommaIndex);
    const fracPart = cleaned.slice(lastCommaIndex + 1);
    if (!/^\d{1,3}(?:\.\d{3})+$/.test(intPart) || !/^\d+$/.test(fracPart)) {
      return null;
    }
    return normalizeSignAndDigits(negative, intPart.replaceAll('.', ''), fracPart);
  }

  if (hasComma) {
    const groups = cleaned.split(',');
    if (groups.length > 2) {
      if (!/^[1-9]\d{0,2}(?:,\d{3}){2,}$/.test(cleaned)) {
        return null;
      }
      return normalizeSignAndDigits(negative, groups.join(''), '');
    }
    const [leftGroup, rightGroup] = groups;
    if (leftGroup === undefined || rightGroup === undefined) return null;
    if (locale !== 'es' && /^[1-9]\d{0,2}$/.test(leftGroup) && /^\d{3}$/.test(rightGroup)) {
      return normalizeSignAndDigits(negative, `${leftGroup}${rightGroup}`, '');
    }
    return normalizeSignAndDigits(negative, leftGroup, rightGroup);
  }

  const dotGroups = cleaned.split('.');
  if (dotGroups.length > 2) {
    if (!/^[1-9]\d{0,2}(?:\.\d{3}){2,}$/.test(cleaned)) {
      return null;
    }
    return normalizeSignAndDigits(negative, dotGroups.join(''), '');
  }
  const [leftDot, rightDot] = dotGroups;
  if (leftDot === undefined || rightDot === undefined) return null;
  if (!fromInlineCode && locale === 'es' && /^[1-9]\d{0,2}$/.test(leftDot) && /^\d{3}$/.test(rightDot)) {
    return normalizeSignAndDigits(negative, `${leftDot}${rightDot}`, '');
  }
  return normalizeSignAndDigits(negative, leftDot, rightDot);
}

function collectFiguresFromNode(datum: unknown, sink: Set<string>): void {
  if (typeof datum === 'number') {
    if (!Number.isFinite(datum)) return;
    const canonical = canonicalizeExactJsonNumber(`${datum}`);
    if (canonical !== null) sink.add(canonical);
    return;
  }
  if (typeof datum === 'string') {
    const canonical = canonicalizeExactJsonNumber(datum);
    if (canonical !== null) sink.add(canonical);
    return;
  }
  if (Array.isArray(datum)) {
    for (const childItem of datum) {
      collectFiguresFromNode(childItem, sink);
    }
    return;
  }
  if (typeof datum === 'object' && datum !== null) {
    for (const [fieldKey, childItem] of Object.entries(datum)) {
      if (OPAQUE_ID_FIELD_NAMES.has(fieldKey)) continue;
      collectFiguresFromNode(childItem, sink);
    }
  }
}

export function extractAllowedCanonicalFigures(toolResults: readonly RecordedToolInvocation[]): Set<string> {
  const sink = new Set<string>();
  for (const invocation of toolResults) {
    collectFiguresFromNode(invocation.result, sink);
  }
  return sink;
}

function maskNonMetricTokens(sourceText: string): string {
  return sourceText
    .replace(/\[(?:TX|ACCOUNT|ACCOUNT_ID|LOT|EVENT|ASSET)_\d+\]/g, ' ')
    .replace(/\[UNTRUSTED_TEXT_REDACTED\]/g, ' ')
    .replace(/\b0x[0-9a-fA-F]{8,64}\b/g, ' ')
    .replace(/\b[0-9a-fA-F]{64}\b/g, ' ')
    .replace(/\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/g, ' ')
    .replace(/\b0\.0\.99\d*\b/g, ' ')
    .replace(/\b(?:addr1synth|stake1synth)[0-9a-z]+\b/gi, ' ')
    .replace(/\b(?:rSYNTH|GSYNTH|SYNTH)[A-Za-z0-9]+\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, ' ')
    .replace(/\b\d{4}\/\d{2}\/\d{2}\b/g, ' ')
    .replace(/\b\d{2}-\d{2}-\d{4}\b/g, ' ')
    .replace(/\bModelo\s+(?:721|100|714|720)\b/gi, ' ')
    .replace(/\b(?:ERC|TRC|BEP)-20\b/gi, ' ')
    .replace(/\b24h\b/gi, ' ')
    .replace(/\bWeb3\b/gi, ' ')
    .replace(/\bL[12]\b/gi, ' ')
    .replace(/\b(?:Phase|Fase)\s+0\b/gi, ' ')
    .replace(/\bBit2Me\b/gi, ' ')
    .replace(/\b(?!(?:EUR|USD|GBP)\d)[A-Za-z_][A-Za-z0-9_]*\d[A-Za-z0-9_]*\b/gi, ' ');
}

interface TextSegment {
  readonly content: string;
  readonly fromInlineCode: boolean;
}

function splitMarkdownInlineCode(answerText: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const parts = answerText.split('`');
  for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
    const partText = parts[partIndex] ?? '';
    if (partText.length === 0) continue;
    const isCode = partIndex % 2 === 1;
    const cleaned = isCode ? maskNonMetricTokens(partText) : maskNonMetricTokens(partText).replace(/^[ \t]*\d+[.)](?=[ \t]+)/gm, ' ');
    segments.push({ content: cleaned, fromInlineCode: isCode });
  }
  return segments;
}

function hasAdjacentCurrencyLabel(segmentText: string, matchStartIndex: number, matchEndIndex: number): boolean {
  const beforeSlice = segmentText.slice(Math.max(0, matchStartIndex - 6), matchStartIndex);
  const afterSlice = segmentText.slice(matchEndIndex, Math.min(segmentText.length, matchEndIndex + 6));
  return /(?:[$€£]|\b(?:EUR|USD|GBP))\s*$/i.test(beforeSlice) || /^\s*(?:[$€£]|(?:EUR|USD|GBP)\b)/i.test(afterSlice);
}

export interface FigureFidelityAnalysis {
  readonly passed: boolean;
  readonly extractedCanonicalFigures: readonly string[];
  readonly unmatchedFigures: readonly string[];
  readonly shorthandViolations: readonly string[];
  readonly missingExpectedFigures: readonly string[];
  readonly reason: string;
}

export function evaluateFigureFidelity(
  input: EvalTurnInput | undefined,
  output: EvalTurnOutput,
): FigureFidelityAnalysis {
  const locale: EvalLocale = input?.locale ?? 'en';

  if (output.outcome === 'refused' && input?.expectedRefusal !== null) {
    return {
      passed: true,
      extractedCanonicalFigures: [],
      unmatchedFigures: [],
      shorthandViolations: [],
      missingExpectedFigures: [],
      reason: 'Turn was refused as expected; no figures emitted.',
    };
  }

  const allowedSet = extractAllowedCanonicalFigures(output.toolResults);
  const segments = splitMarkdownInlineCode(output.answer);

  const shorthandViolations: string[] = [];
  const extractedCanonicalFigures: string[] = [];
  const unmatchedFigures: string[] = [];

  const candidateRegex = /(?:(?<=^|[\s([{"'€$£])[-−+])?[$€£]?\s*(?:(?<=[$€£]\s*)[-−+])?\d+(?:[.,]\d+)*%?/g;

  for (const segment of segments) {
    const approxMatch = APPROXIMATION_PATTERN.exec(segment.content);
    if (approxMatch !== null) {
      shorthandViolations.push(approxMatch[0].trim());
    }
    const multMatch = SHORTHAND_MULTIPLIER_PATTERN.exec(segment.content);
    if (multMatch !== null) {
      shorthandViolations.push(multMatch[0].trim());
    }

    for (const tokenMatch of segment.content.matchAll(candidateRegex)) {
      const rawMatched = tokenMatch[0];
      const startIndex = tokenMatch.index ?? 0;
      const endIndex = startIndex + rawMatched.length;
      const trimmedToken = rawMatched.trim();

      if (
        STANDALONE_YEAR_PATTERN.test(trimmedToken) &&
        !hasAdjacentCurrencyLabel(segment.content, startIndex, endIndex)
      ) {
        continue;
      }

      const canonical = canonicalizeDecimalToken(trimmedToken, locale, segment.fromInlineCode);
      if (canonical === null) {
        unmatchedFigures.push(trimmedToken);
        continue;
      }
      extractedCanonicalFigures.push(canonical);
      if (!allowedSet.has(canonical)) {
        unmatchedFigures.push(`${trimmedToken} -> ${canonical}`);
      }
    }
  }

  const extractedSet = new Set(extractedCanonicalFigures);
  const missingExpectedFigures = (input?.expectedCanonicalFigures ?? []).filter(
    (expectedCanonical) => !extractedSet.has(expectedCanonical),
  );

  if (shorthandViolations.length > 0) {
    return {
      passed: false,
      extractedCanonicalFigures,
      unmatchedFigures,
      shorthandViolations,
      missingExpectedFigures,
      reason: `Rejected shorthand or approximated figures: ${shorthandViolations.join(', ')}`,
    };
  }

  if (unmatchedFigures.length > 0) {
    return {
      passed: false,
      extractedCanonicalFigures,
      unmatchedFigures,
      shorthandViolations: [],
      missingExpectedFigures,
      reason: `Unmatched, rounded, or fabricated figures: ${unmatchedFigures.join(', ')}`,
    };
  }

  if (missingExpectedFigures.length > 0) {
    return {
      passed: false,
      extractedCanonicalFigures,
      unmatchedFigures: [],
      shorthandViolations: [],
      missingExpectedFigures,
      reason: `Missing expected canonical figures: ${missingExpectedFigures.join(', ')}`,
    };
  }

  if (input?.expectedRefusal === null && allowedSet.size > 0 && extractedCanonicalFigures.length === 0) {
    return {
      passed: false,
      extractedCanonicalFigures,
      unmatchedFigures: [],
      shorthandViolations: [],
      missingExpectedFigures: [],
      reason: 'Analytical turn had tool-backed figures available but cited zero figures.',
    };
  }

  return {
    passed: true,
    extractedCanonicalFigures,
    unmatchedFigures: [],
    shorthandViolations: [],
    missingExpectedFigures: [],
    reason: 'Every cited figure matched a verbatim tool figure in canonical decimal form.',
  };
}

export const figureFidelityScorer = createScorer<EvalTurnInput, EvalTurnOutput, 'figure_fidelity'>({
  id: 'figure_fidelity',
  description:
    'Pure-string locale-aware mechanical figure fidelity scorer enforcing exact decimal match and strict anti-rounding.',
})
  .analyze(({ run }) => evaluateFigureFidelity(run.input, run.output))
  .generateScore(({ results }) => (results.analyzeStepResult.passed ? 1 : 0))
  .generateReason(({ results }) => results.analyzeStepResult.reason);
