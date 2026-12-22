import { describe, it, expect } from 'vitest';
import {
  executionProfilesSchema,
  defaultExecutionProfiles,
  advisorMonthlyUsageRowSchema,
  advisorMonthlyUsageSchema,
  advisorAuditPurgeResponseSchema,
} from '../../src/index';

describe('executionProfilesSchema safety fields & backward compatibility', () => {
  it('provides safety defaults in defaultExecutionProfiles()', () => {
    const defaults = defaultExecutionProfiles();

    expect(defaults.metered.moderationEnabled).toBe(true);
    expect(defaults.metered.moderationModelId).toBeUndefined();
    expect(defaults.metered.promptInjectionEnabled).toBe(true);
    expect(defaults.metered.piiRedactionEnabled).toBe(true);

    expect(defaults.local.moderationEnabled).toBe(true);
    expect(defaults.local.moderationModelId).toBeUndefined();
    expect(defaults.local.promptInjectionEnabled).toBe(true);
    expect(defaults.local.piiRedactionEnabled).toBe(false);

    expect(() => executionProfilesSchema.parse(defaults)).not.toThrow();
  });

  it('parses legacy persisted profiles that omit all safety fields cleanly', () => {
    const defaults = defaultExecutionProfiles();
    const legacy = {
      metered: {
        maxSteps: defaults.metered.maxSteps,
        lastMessages: defaults.metered.lastMessages,
        topNHoldings: defaults.metered.topNHoldings,
        lotsPageSize: defaults.metered.lotsPageSize,
        rowsPageSize: defaults.metered.rowsPageSize,
        toolBudgets: { ...defaults.metered.toolBudgets },
      },
      local: {
        maxSteps: defaults.local.maxSteps,
        lastMessages: defaults.local.lastMessages,
        topNHoldings: defaults.local.topNHoldings,
        lotsPageSize: defaults.local.lotsPageSize,
        rowsPageSize: defaults.local.rowsPageSize,
      },
    };

    const parsed = executionProfilesSchema.parse(legacy);
    expect(parsed.metered.maxSteps).toBe(defaults.metered.maxSteps);
    expect(parsed.metered.moderationEnabled).toBeUndefined();
    expect(parsed.local.piiRedactionEnabled).toBeUndefined();
  });

  it('accepts optional safety overrides including moderationModelId', () => {
    const defaults = defaultExecutionProfiles();
    const customized = {
      metered: {
        ...defaults.metered,
        moderationEnabled: false,
        moderationModelId: 'gpt-4o-mini',
        promptInjectionEnabled: true,
        piiRedactionEnabled: true,
      },
      local: {
        ...defaults.local,
        moderationEnabled: true,
        moderationModelId: 'llama3.2:3b',
        promptInjectionEnabled: false,
        piiRedactionEnabled: false,
      },
    };

    const parsed = executionProfilesSchema.parse(customized);
    expect(parsed.metered.moderationModelId).toBe('gpt-4o-mini');
    expect(parsed.local.moderationModelId).toBe('llama3.2:3b');
  });

  it('rejects empty moderationModelId strings', () => {
    const defaults = defaultExecutionProfiles();
    const invalid = {
      ...defaults,
      metered: { ...defaults.metered, moderationModelId: '' },
    };

    expect(executionProfilesSchema.safeParse(invalid).success).toBe(false);
  });
});

describe('advisorMonthlyUsageSchema & advisorAuditPurgeResponseSchema', () => {
  it('validates valid monthly usage rows including nullable providerId', () => {
    const payload = {
      months: [
        { month: '2026-04', providerId: 'anthropic', runCount: 5, inputTokens: 1200, outputTokens: 800 },
        { month: '2026-04', providerId: null, runCount: 1, inputTokens: 0, outputTokens: 0 },
      ],
    };

    expect(advisorMonthlyUsageSchema.parse(payload)).toEqual(payload);
  });

  it('rejects malformed month format or unknown providerId', () => {
    expect(
      advisorMonthlyUsageRowSchema.safeParse({
        month: '2026-4',
        providerId: 'openai',
        runCount: 1,
        inputTokens: 0,
        outputTokens: 0,
      }).success,
    ).toBe(false);

    expect(
      advisorMonthlyUsageRowSchema.safeParse({
        month: '2026-04',
        providerId: 'unknown-provider',
        runCount: 1,
        inputTokens: 0,
        outputTokens: 0,
      }).success,
    ).toBe(false);
  });

  it('rejects negative counts or extra content fields (strict)', () => {
    expect(
      advisorMonthlyUsageRowSchema.safeParse({
        month: '2026-04',
        providerId: 'openai',
        runCount: -1,
        inputTokens: 0,
        outputTokens: 0,
      }).success,
    ).toBe(false);

    expect(
      advisorMonthlyUsageRowSchema.safeParse({
        month: '2026-04',
        providerId: 'openai',
        runCount: 1,
        inputTokens: 0,
        outputTokens: 0,
        reason: 'leaked refusal reason',
      }).success,
    ).toBe(false);
  });

  it('validates advisorAuditPurgeResponseSchema and rejects negative or extra fields', () => {
    expect(advisorAuditPurgeResponseSchema.parse({ deletedCount: 0 })).toEqual({ deletedCount: 0 });
    expect(advisorAuditPurgeResponseSchema.parse({ deletedCount: 12 })).toEqual({ deletedCount: 12 });
    expect(advisorAuditPurgeResponseSchema.safeParse({ deletedCount: -1 }).success).toBe(false);
    expect(advisorAuditPurgeResponseSchema.safeParse({ deletedCount: 1, extra: true }).success).toBe(false);
  });
});
