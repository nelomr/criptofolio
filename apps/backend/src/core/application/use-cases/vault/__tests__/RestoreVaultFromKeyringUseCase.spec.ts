import { describe, it, expect, vi } from 'vitest';
import type { IVaultCredentialsPort } from '../../../../domain/ports/IVaultCredentialsPort.js';
import type {
  IVaultKeyringPort,
  VaultKeyringLookupResult,
} from '../../../../domain/ports/IVaultKeyringPort.js';
import type { VaultRememberStatus } from '@criptofolio/shared-types';
import { AesGcmCryptographyAdapter } from '../../../../infrastructure/adapters/AesGcmCryptographyAdapter.js';
import { UnlockVaultUseCase } from '../UnlockVaultUseCase.js';
import { RestoreVaultFromKeyringUseCase } from '../RestoreVaultFromKeyringUseCase.js';

function createMemoryCredentials(): IVaultCredentialsPort & { store: Map<string, Buffer> } {
  const store = new Map<string, Buffer>();
  return {
    store,
    getConfiguredServices: async () => [],
    getEnabledServices: async () => [],
    setServiceEnabled: async () => undefined,
    saveCredential: async () => undefined,
    getCredential: async () => null,
    getMetadata: async (key) => store.get(key) ?? null,
    setMetadata: async (key, value) => {
      store.set(key, value);
    },
  };
}

function createFakeKeyring(initialResult: VaultKeyringLookupResult): IVaultKeyringPort & {
  deleteCalls: number;
} {
  let current = initialResult;
  const fake = {
    deleteCalls: 0,
    getRememberedKey: async (): Promise<VaultKeyringLookupResult> => current,
    saveRememberedKey: async () => ({ kind: 'saved' as const }),
    deleteRememberedKey: async (): Promise<void> => {
      fake.deleteCalls += 1;
      current = { kind: 'not_found' };
    },
    getStatus: async (): Promise<VaultRememberStatus> => {
      if (current.kind === 'found') return { kind: 'remembered' };
      if (current.kind === 'not_found') return { kind: 'not_remembered' };
      return current;
    },
  };
  return fake;
}

describe('RestoreVaultFromKeyringUseCase', () => {
  it('restores and unlocks the vault when remembered 32-byte key verifies against verification_payload, scrubbing the temp buffer', async () => {
    const credentials = createMemoryCredentials();
    const setupCrypto = new AesGcmCryptographyAdapter();
    const unlockUseCase = new UnlockVaultUseCase(setupCrypto, credentials);
    await unlockUseCase.execute('correct-horse-battery-staple');

    const rememberedKey = setupCrypto.copyMasterKey();
    expect(rememberedKey).not.toBeNull();
    const tempLookupBuffer = Buffer.from(rememberedKey!);

    const bootCrypto = new AesGcmCryptographyAdapter();
    const keyring = createFakeKeyring({ kind: 'found', key: tempLookupBuffer });
    const restoreUseCase = new RestoreVaultFromKeyringUseCase(bootCrypto, credentials, keyring);

    const result = await restoreUseCase.execute();

    expect(result).toEqual({ restored: true });
    expect(bootCrypto.isUnlocked()).toBe(true);
    expect(keyring.deleteCalls).toBe(0);
    // Temp lookup buffer must be scrubbed while bootCrypto keeps its defensive copy
    expect(tempLookupBuffer.equals(Buffer.alloc(32, 0))).toBe(true);
    expect(bootCrypto.copyMasterKey()?.equals(rememberedKey!)).toBe(true);
  });

  it('fails closed, locks crypto, deletes keyring entry, and scrubs temp key when verification fails (stale key)', async () => {
    const credentials = createMemoryCredentials();
    const setupCrypto = new AesGcmCryptographyAdapter();
    await new UnlockVaultUseCase(setupCrypto, credentials).execute('original-password');

    const staleKey = Buffer.alloc(32, 0xee);
    const bootCrypto = new AesGcmCryptographyAdapter();
    const keyring = createFakeKeyring({ kind: 'found', key: staleKey });
    const restoreUseCase = new RestoreVaultFromKeyringUseCase(bootCrypto, credentials, keyring);

    const result = await restoreUseCase.execute();

    expect(result).toEqual({ restored: false });
    expect(bootCrypto.isUnlocked()).toBe(false);
    expect(keyring.deleteCalls).toBe(1);
    expect(staleKey.equals(Buffer.alloc(32, 0))).toBe(true);
  });

  it('never creates verification_payload when missing (wiped DB), deletes orphaned keyring entry, and stays locked', async () => {
    const credentials = createMemoryCredentials();
    const setMetadataSpy = vi.spyOn(credentials, 'setMetadata');
    const orphanedKey = Buffer.alloc(32, 0xab);
    const bootCrypto = new AesGcmCryptographyAdapter();
    const keyring = createFakeKeyring({ kind: 'found', key: orphanedKey });
    const restoreUseCase = new RestoreVaultFromKeyringUseCase(bootCrypto, credentials, keyring);

    const result = await restoreUseCase.execute();

    expect(result).toEqual({ restored: false });
    expect(bootCrypto.isUnlocked()).toBe(false);
    expect(keyring.deleteCalls).toBe(1);
    expect(setMetadataSpy).not.toHaveBeenCalled();
    expect(credentials.store.has('verification_payload')).toBe(false);
    expect(orphanedKey.equals(Buffer.alloc(32, 0))).toBe(true);
  });

  it('deletes malformed (non-32-byte) keyring buffer, scrubs it, and stays locked without crashing', async () => {
    const credentials = createMemoryCredentials();
    const malformedKey = Buffer.alloc(16, 0x7f);
    const bootCrypto = new AesGcmCryptographyAdapter();
    const keyring = createFakeKeyring({ kind: 'found', key: malformedKey });
    const restoreUseCase = new RestoreVaultFromKeyringUseCase(bootCrypto, credentials, keyring);

    const result = await restoreUseCase.execute();

    expect(result).toEqual({ restored: false });
    expect(bootCrypto.isUnlocked()).toBe(false);
    expect(keyring.deleteCalls).toBe(1);
    expect(malformedKey.equals(Buffer.alloc(16, 0))).toBe(true);
  });

  it('remains locked cleanly when keyring returns not_found or unavailable', async () => {
    const credentials = createMemoryCredentials();
    const bootCrypto = new AesGcmCryptographyAdapter();

    const notFoundKeyring = createFakeKeyring({ kind: 'not_found' });
    const res1 = await new RestoreVaultFromKeyringUseCase(
      bootCrypto,
      credentials,
      notFoundKeyring,
    ).execute();
    expect(res1).toEqual({ restored: false });
    expect(bootCrypto.isUnlocked()).toBe(false);
    expect(notFoundKeyring.deleteCalls).toBe(0);

    const unavailableKeyring = createFakeKeyring({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    const res2 = await new RestoreVaultFromKeyringUseCase(
      bootCrypto,
      credentials,
      unavailableKeyring,
    ).execute();
    expect(res2).toEqual({ restored: false });
    expect(bootCrypto.isUnlocked()).toBe(false);
    expect(unavailableKeyring.deleteCalls).toBe(0);
  });
});
