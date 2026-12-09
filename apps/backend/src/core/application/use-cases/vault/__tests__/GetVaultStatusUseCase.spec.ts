import { describe, it, expect } from 'vitest';
import type { ICryptographyPort } from '../../../../domain/ports/ICryptographyPort.js';
import type { IVaultCredentialsPort } from '../../../../domain/ports/IVaultCredentialsPort.js';
import type { IVaultKeyringPort } from '../../../../domain/ports/IVaultKeyringPort.js';
import type { VaultRememberStatus } from '@criptofolio/shared-types';
import { GetVaultStatusUseCase } from '../GetVaultStatusUseCase.js';

function stubCrypto(unlocked: boolean): ICryptographyPort {
  return {
    initialize: async () => undefined,
    isUnlocked: () => unlocked,
    lock: () => undefined,
    encrypt: async (b) => ({ ciphertext: b, iv: Buffer.alloc(12), authTag: Buffer.alloc(16) }),
    decrypt: async (a) => a.ciphertext,
  };
}

function stubCredentials(configured: string[], enabled: string[]): IVaultCredentialsPort {
  return {
    getConfiguredServices: async () => configured,
    getEnabledServices: async () => enabled,
    setServiceEnabled: async () => undefined,
    saveCredential: async () => undefined,
    getCredential: async () => null,
    getMetadata: async () => null,
    setMetadata: async () => undefined,
  };
}

function stubKeyring(status: VaultRememberStatus): IVaultKeyringPort {
  return {
    getRememberedKey: async () => ({ kind: 'not_found' }),
    saveRememberedKey: async () => ({ kind: 'saved' }),
    deleteRememberedKey: async () => undefined,
    getStatus: async () => status,
  };
}

describe('GetVaultStatusUseCase', () => {
  it('returns rememberOnDevice status alongside empty services when vault is locked', async () => {
    const useCase = new GetVaultStatusUseCase(
      stubCrypto(false),
      stubCredentials(['openai'], ['openai']),
      stubKeyring({ kind: 'not_remembered' }),
    );

    expect(await useCase.execute()).toEqual({
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'not_remembered' },
    });
  });

  it('returns unavailable rememberOnDevice reason when keyring is unavailable', async () => {
    const useCase = new GetVaultStatusUseCase(
      stubCrypto(false),
      stubCredentials([], []),
      stubKeyring({ kind: 'unavailable', reason: 'keyring_unavailable' }),
    );

    expect(await useCase.execute()).toEqual({
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'unavailable', reason: 'keyring_unavailable' },
    });
  });

  it('returns configuredServices, enabledServices, and rememberOnDevice when unlocked', async () => {
    const useCase = new GetVaultStatusUseCase(
      stubCrypto(true),
      stubCredentials(['openai', 'kraken'], ['openai']),
      stubKeyring({ kind: 'remembered' }),
    );

    expect(await useCase.execute()).toEqual({
      isUnlocked: true,
      configuredServices: ['openai', 'kraken'],
      enabledServices: ['openai'],
      rememberOnDevice: { kind: 'remembered' },
    });
  });
});
