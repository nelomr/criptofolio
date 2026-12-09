import { describe, it, expect, vi } from 'vitest';
import type { IMasterKeyExporterPort } from '../../../../domain/ports/IMasterKeyExporterPort.js';
import type { IVaultKeyringPort } from '../../../../domain/ports/IVaultKeyringPort.js';
import type { VaultRememberStatus } from '@criptofolio/shared-types';
import { AesGcmCryptographyAdapter } from '../../../../infrastructure/adapters/AesGcmCryptographyAdapter.js';
import { SetVaultRememberUseCase } from '../SetVaultRememberUseCase.js';

function createFakeKeyring(available = true): IVaultKeyringPort & {
  savedKeyBytes: Buffer | null;
  deleteCalls: number;
} {
  let savedKeyBytes: Buffer | null = null;
  const keyring = {
    get savedKeyBytes() {
      return savedKeyBytes;
    },
    deleteCalls: 0,
    getRememberedKey: async () => {
      if (!available) return { kind: 'unavailable' as const, reason: 'keyring_unavailable' as const };
      if (!savedKeyBytes) return { kind: 'not_found' as const };
      return { kind: 'found' as const, key: Buffer.from(savedKeyBytes) };
    },
    saveRememberedKey: async (key: Buffer) => {
      if (!available) return { kind: 'unavailable' as const, reason: 'keyring_unavailable' as const };
      savedKeyBytes = Buffer.from(key);
      return { kind: 'saved' as const };
    },
    deleteRememberedKey: async () => {
      keyring.deleteCalls += 1;
      savedKeyBytes = null;
    },
    getStatus: async (): Promise<VaultRememberStatus> => {
      if (!available) return { kind: 'unavailable', reason: 'keyring_unavailable' };
      return savedKeyBytes ? { kind: 'remembered' } : { kind: 'not_remembered' };
    },
  };
  return keyring;
}

describe('SetVaultRememberUseCase', () => {
  it('throws VAULT_LOCKED when vault is locked without touching keyring', async () => {
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    const keyring = createFakeKeyring(true);
    const saveSpy = vi.spyOn(keyring, 'saveRememberedKey');
    const useCase = new SetVaultRememberUseCase(cryptoAdapter, cryptoAdapter, keyring);

    await expect(useCase.execute(true)).rejects.toThrow('VAULT_LOCKED');
    await expect(useCase.execute(false)).rejects.toThrow('VAULT_LOCKED');
    expect(saveSpy).not.toHaveBeenCalled();
    expect(keyring.deleteCalls).toBe(0);
  });

  it('exports key copy, saves to keyring, scrubs exported buffer, and returns remembered when unlocked', async () => {
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    const expectedKey = Buffer.alloc(32, 0x5a);
    await cryptoAdapter.initialize(expectedKey);

    let capturedCopy: Buffer | null = null;
    const exporter: IMasterKeyExporterPort = {
      copyMasterKey: () => {
        capturedCopy = cryptoAdapter.copyMasterKey();
        return capturedCopy;
      },
    };
    const keyring = createFakeKeyring(true);
    const useCase = new SetVaultRememberUseCase(cryptoAdapter, exporter, keyring);

    const status = await useCase.execute(true);

    expect(status).toEqual({ kind: 'remembered' });
    expect(keyring.savedKeyBytes?.equals(expectedKey)).toBe(true);
    // Exported temporary buffer must be scrubbed in finally
    expect(capturedCopy).not.toBeNull();
    expect(capturedCopy!.equals(Buffer.alloc(32, 0))).toBe(true);
    // Active vault stays unlocked with intact masterKey
    expect(cryptoAdapter.isUnlocked()).toBe(true);
    expect(cryptoAdapter.copyMasterKey()?.equals(expectedKey)).toBe(true);
  });

  it('scrubs exported copy, throws KEYRING_UNAVAILABLE, and keeps vault unlocked when keyring is unavailable', async () => {
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    const expectedKey = Buffer.alloc(32, 0x6b);
    await cryptoAdapter.initialize(expectedKey);

    let capturedCopy: Buffer | null = null;
    const exporter: IMasterKeyExporterPort = {
      copyMasterKey: () => {
        capturedCopy = cryptoAdapter.copyMasterKey();
        return capturedCopy;
      },
    };
    const keyring = createFakeKeyring(false);
    const useCase = new SetVaultRememberUseCase(cryptoAdapter, exporter, keyring);

    await expect(useCase.execute(true)).rejects.toThrow('KEYRING_UNAVAILABLE');
    expect(capturedCopy).not.toBeNull();
    expect(capturedCopy!.equals(Buffer.alloc(32, 0))).toBe(true);
    expect(cryptoAdapter.isUnlocked()).toBe(true);
  });

  it('deletes remembered key and keeps vault unlocked when remember is false', async () => {
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    await cryptoAdapter.initialize(Buffer.alloc(32, 0x21));
    const keyring = createFakeKeyring(true);
    const useCase = new SetVaultRememberUseCase(cryptoAdapter, cryptoAdapter, keyring);

    await useCase.execute(true);
    const status = await useCase.execute(false);

    expect(status).toEqual({ kind: 'not_remembered' });
    expect(keyring.deleteCalls).toBe(1);
    expect(cryptoAdapter.isUnlocked()).toBe(true);
  });
});
