import { z } from 'zod';

export const VaultRememberUnavailableReasonSchema = z.enum([
  'keyring_unavailable',
  'demo_mode',
]);

export type VaultRememberUnavailableReason = z.infer<
  typeof VaultRememberUnavailableReasonSchema
>;

export const VaultRememberStatusSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('remembered') }),
  z.object({ kind: z.literal('not_remembered') }),
  z.object({
    kind: z.literal('unavailable'),
    reason: VaultRememberUnavailableReasonSchema,
  }),
]);

export type VaultRememberStatus = z.infer<typeof VaultRememberStatusSchema>;

export const VaultStatusSchema = z.object({
  isUnlocked: z.boolean(),
  configuredServices: z.array(z.string()),
  enabledServices: z.array(z.string()),
  rememberOnDevice: VaultRememberStatusSchema,
});

export type VaultStatus = z.infer<typeof VaultStatusSchema>;

export const UnlockVaultRequestSchema = z.object({
  password: z.string().min(1),
  rememberOnDevice: z.boolean().optional(),
});

export type UnlockVaultRequest = z.infer<typeof UnlockVaultRequestSchema>;

export const SetVaultRememberRequestSchema = z.object({
  remember: z.boolean(),
});

export type SetVaultRememberRequest = z.infer<typeof SetVaultRememberRequestSchema>;
