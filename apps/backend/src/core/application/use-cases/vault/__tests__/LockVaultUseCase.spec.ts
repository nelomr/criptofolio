import { describe, it, expect } from 'vitest';
import type { IVaultKeyringPort } from '../../../../domain/ports/IVaultKeyringPort.js';
import type { VaultRememberStatus } from '@criptofolio/shared-types';
import { AesGcmCryptographyAdapter } from '../../../../infrastructure/adapters/AesGcmCryptographyAdapter.js';
import { LockVaultUseCase } from '../LockVaultUseCase.js';

function createMemoryKeyring(
  initialStatus: VaultRememberStatus,
): IVaultKeyringPort & { deleteCalls: number } {
  let status = initialStatus;
  const keyring = {
    deleteCalls: 0,
    getRememberedKey: async () => ({ kind: 'not_found' as const }),
    saveRememberedKey: async () => {
      if (status.kind === 'unavailable') {
        return { kind: 'unavailable' as const, reason: 'keyring_unavailable' as const };
      }
      status = { kind: 'remembered' };
      return { kind: 'saved' as const };
    },
    deleteRememberedKey: async () => {
      keyring.deleteCalls += 1;
      if (status.kind !== 'unavailable') {
        status = { kind: 'not_remembered' };
      }
    },
    getStatus: async () => status,
  };
  return keyring;
}

describe('LockVaultUseCase', () => {
  it('scrubs in-memory masterKey and deletes remembered keyring entry', async () => {
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    await cryptoAdapter.initialize(Buffer.alloc(32, 0x33));
    const internalRef = Reflect.get(cryptoAdapter, 'masterKey') as Buffer;

    const keyring = createMemoryKeyring({ kind: 'remembered' });
    const useCase = new LockVaultUseCase(cryptoAdapter, keyring);

    const status = await useCase.execute();

    expect(cryptoAdapter.isUnlocked()).toBe(false);
    expect(internalRef.equals(Buffer.alloc(32, 0))).toBe(true);
    expect(keyring.deleteCalls).toBe(1);
    expect(status).toEqual({ kind: 'not_remembered' });
  });

  it('is idempotent when already locked or when keyring is unavailable', async () => {
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    const unavailableKeyring = createMemoryKeyring({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    const useCase = new LockVaultUseCase(cryptoAdapter, unavailableKeyring);

    const first = await useCase.execute();
    const second = await useCase.execute();

    expect(cryptoAdapter.isUnlocked()).toBe(false);
    expect(unavailableKeyring.deleteCalls).toBe(2);
    expect(first).toEqual({ kind: 'unavailable', reason: 'keyring_unavailable' });
    expect(second).toEqual({ kind: 'unavailable', reason: 'keyring_unavailable' });
  });
});
