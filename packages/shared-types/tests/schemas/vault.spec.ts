import { describe, it, expect } from 'vitest';
import {
  VaultRememberUnavailableReasonSchema,
  VaultRememberStatusSchema,
  VaultStatusSchema,
  UnlockVaultRequestSchema,
  SetVaultRememberRequestSchema,
  type VaultRememberUnavailableReason,
  type VaultRememberStatus,
  type VaultStatus,
  type UnlockVaultRequest,
  type SetVaultRememberRequest,
} from '../../src/index.js';

describe('VaultRememberUnavailableReasonSchema', () => {
  it('accepts keyring_unavailable and demo_mode', () => {
    const reasons: VaultRememberUnavailableReason[] = ['keyring_unavailable', 'demo_mode'];
    for (const reason of reasons) {
      expect(VaultRememberUnavailableReasonSchema.safeParse(reason).success).toBe(true);
    }
  });

  it('rejects unknown reasons', () => {
    expect(VaultRememberUnavailableReasonSchema.safeParse('unknown').success).toBe(false);
    expect(VaultRememberUnavailableReasonSchema.safeParse('').success).toBe(false);
  });
});

describe('VaultRememberStatusSchema', () => {
  it('accepts remembered and not_remembered variants', () => {
    const remembered: VaultRememberStatus = { kind: 'remembered' };
    const notRemembered: VaultRememberStatus = { kind: 'not_remembered' };

    expect(VaultRememberStatusSchema.parse(remembered)).toEqual({ kind: 'remembered' });
    expect(VaultRememberStatusSchema.parse(notRemembered)).toEqual({ kind: 'not_remembered' });
  });

  it('accepts unavailable variants with a valid reason', () => {
    const keyringUnavailable: VaultRememberStatus = {
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    };
    const demoMode: VaultRememberStatus = {
      kind: 'unavailable',
      reason: 'demo_mode',
    };

    expect(VaultRememberStatusSchema.parse(keyringUnavailable)).toEqual(keyringUnavailable);
    expect(VaultRememberStatusSchema.parse(demoMode)).toEqual(demoMode);
  });

  it('rejects unavailable without reason or with an invalid reason', () => {
    expect(VaultRememberStatusSchema.safeParse({ kind: 'unavailable' }).success).toBe(false);
    expect(
      VaultRememberStatusSchema.safeParse({ kind: 'unavailable', reason: 'other' }).success,
    ).toBe(false);
  });

  it('rejects unknown kind values', () => {
    expect(VaultRememberStatusSchema.safeParse({ kind: 'enabled' }).success).toBe(false);
  });
});

describe('VaultStatusSchema', () => {
  it('accepts valid unlocked and locked vault statuses', () => {
    const unlocked: VaultStatus = {
      isUnlocked: true,
      configuredServices: ['openai', 'binance'],
      enabledServices: ['openai'],
      rememberOnDevice: { kind: 'remembered' },
    };
    const locked: VaultStatus = {
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'unavailable', reason: 'demo_mode' },
    };

    expect(VaultStatusSchema.parse(unlocked)).toEqual(unlocked);
    expect(VaultStatusSchema.parse(locked)).toEqual(locked);
  });

  it('rejects status missing rememberOnDevice or with invalid fields', () => {
    expect(
      VaultStatusSchema.safeParse({
        isUnlocked: true,
        configuredServices: [],
        enabledServices: [],
      }).success,
    ).toBe(false);

    expect(
      VaultStatusSchema.safeParse({
        isUnlocked: 'yes',
        configuredServices: [],
        enabledServices: [],
        rememberOnDevice: { kind: 'not_remembered' },
      }).success,
    ).toBe(false);
  });
});

describe('UnlockVaultRequestSchema', () => {
  it('accepts password alone or with optional rememberOnDevice boolean', () => {
    const minimal: UnlockVaultRequest = { password: 'correct-horse-battery-staple' };
    const withRememberTrue: UnlockVaultRequest = {
      password: 'correct-horse-battery-staple',
      rememberOnDevice: true,
    };
    const withRememberFalse: UnlockVaultRequest = {
      password: 'correct-horse-battery-staple',
      rememberOnDevice: false,
    };

    expect(UnlockVaultRequestSchema.parse(minimal)).toEqual(minimal);
    expect(UnlockVaultRequestSchema.parse(withRememberTrue)).toEqual(withRememberTrue);
    expect(UnlockVaultRequestSchema.parse(withRememberFalse)).toEqual(withRememberFalse);
  });

  it('rejects empty password or non-boolean rememberOnDevice', () => {
    expect(UnlockVaultRequestSchema.safeParse({ password: '' }).success).toBe(false);
    expect(
      UnlockVaultRequestSchema.safeParse({ password: 'secret', rememberOnDevice: 'true' }).success,
    ).toBe(false);
  });
});

describe('SetVaultRememberRequestSchema', () => {
  it('accepts boolean remember values', () => {
    const enable: SetVaultRememberRequest = { remember: true };
    const disable: SetVaultRememberRequest = { remember: false };

    expect(SetVaultRememberRequestSchema.parse(enable)).toEqual(enable);
    expect(SetVaultRememberRequestSchema.parse(disable)).toEqual(disable);
  });

  it('rejects missing or non-boolean remember values', () => {
    expect(SetVaultRememberRequestSchema.safeParse({}).success).toBe(false);
    expect(SetVaultRememberRequestSchema.safeParse({ remember: 'true' }).success).toBe(false);
  });
});
