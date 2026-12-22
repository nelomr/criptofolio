import { z } from 'zod';
import { executionProfilesSchema, defaultExecutionProfiles, type ExecutionProfiles } from '@criptofolio/shared-types';
import type { IUserSettingsPort } from '../../../domain/ports/IUserSettingsPort.js';

export const EXECUTION_PROFILES_SETTINGS_KEY = 'ai_advisor_execution_profiles';

const storedRowSchema = z
  .object({
    metered: z.object({ toolBudgets: z.record(z.string(), z.unknown()) }).passthrough(),
    local: z.object({}).passthrough(),
  })
  .passthrough();

interface SafetyProfileDefaults {
  readonly moderationEnabled?: boolean;
  readonly moderationModelId?: string;
  readonly promptInjectionEnabled?: boolean;
  readonly piiRedactionEnabled?: boolean;
}

function mergeSafetyFields(
  storedProfile: Record<string, unknown>,
  defaults: SafetyProfileDefaults,
): Record<string, unknown> {
  return {
    ...(defaults.moderationEnabled !== undefined ? { moderationEnabled: defaults.moderationEnabled } : {}),
    ...(defaults.moderationModelId !== undefined ? { moderationModelId: defaults.moderationModelId } : {}),
    ...(defaults.promptInjectionEnabled !== undefined
      ? { promptInjectionEnabled: defaults.promptInjectionEnabled }
      : {}),
    ...(defaults.piiRedactionEnabled !== undefined ? { piiRedactionEnabled: defaults.piiRedactionEnabled } : {}),
    ...storedProfile,
  };
}

/**
 * Lays the stored tool budgets and optional safety flags over the code defaults, so a row saved
 * before a tool or safety toggle existed upgrades transparently instead of failing validation or
 * losing its default guardrails. Core numeric ceilings stay required, so a corrupted row is still
 * rejected rather than silently patched.
 */
function mergeStoredOverDefaults(stored: unknown): unknown {
  const shape = storedRowSchema.safeParse(stored);
  if (!shape.success) return stored;
  const defaults = defaultExecutionProfiles();
  return {
    ...shape.data,
    metered: {
      ...mergeSafetyFields(shape.data.metered, defaults.metered),
      toolBudgets: { ...defaults.metered.toolBudgets, ...shape.data.metered.toolBudgets },
    },
    local: mergeSafetyFields(shape.data.local, defaults.local),
  };
}

/**
 * Unlike `readModelChain` (`null` on unset, since an unset chain is a real failure),
 * an unset execution-profiles key resolves to the code defaults — the limits always exist,
 * whether or not the user has ever edited them.
 */
export async function readExecutionProfiles(userSettingsPort: IUserSettingsPort): Promise<ExecutionProfiles> {
  const raw = await userSettingsPort.getSetting(EXECUTION_PROFILES_SETTINGS_KEY);
  if (raw === null) {
    return defaultExecutionProfiles();
  }
  return executionProfilesSchema.parse(mergeStoredOverDefaults(JSON.parse(raw)));
}

export async function writeExecutionProfiles(
  userSettingsPort: IUserSettingsPort,
  profiles: ExecutionProfiles,
): Promise<void> {
  const validated = executionProfilesSchema.parse(profiles);
  await userSettingsPort.setSetting(EXECUTION_PROFILES_SETTINGS_KEY, JSON.stringify(validated));
}
