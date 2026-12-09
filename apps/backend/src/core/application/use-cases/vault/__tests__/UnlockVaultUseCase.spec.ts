import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import type { EncryptedArtifact, ICryptographyPort } from '../../../../domain/ports/ICryptographyPort.js';
import type { IMasterKeyExporterPort } from '../../../../domain/ports/IMasterKeyExporterPort.js';
import type { IVaultCredentialsPort } from '../../../../domain/ports/IVaultCredentialsPort.js';
import type { IVaultKeyringPort } from '../../../../domain/ports/IVaultKeyringPort.js';
import { AesGcmCryptographyAdapter } from '../../../../infrastructure/adapters/AesGcmCryptographyAdapter.js';
import { UnlockVaultUseCase } from '../UnlockVaultUseCase.js';

/** A reversible stand-in: the ciphertext is the plaintext, so the stored verifier text is observable. */
const passthroughCrypto: ICryptographyPort = {
  initialize: async () => undefined,
  isUnlocked: () => true,
  lock: () => undefined,
  encrypt: async (plain: Buffer): Promise<EncryptedArtifact> => ({
    ciphertext: Buffer.from(plain),
    iv: Buffer.alloc(12),
    authTag: Buffer.alloc(16),
  }),
  decrypt: async (artifact: EncryptedArtifact) => Buffer.from(artifact.ciphertext),
};

function memoryCredentials(): IVaultCredentialsPort & { store: Map<string, Buffer> } {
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

describe('UnlockVaultUseCase verifier', () => {
  it('stores the product verifier on first unlock, and the vault then unlocks with it', async () => {
    const credentials = memoryCredentials();
    const useCase = new UnlockVaultUseCase(passthroughCrypto, credentials);

    await useCase.execute(crypto.randomUUID());
    const stored = credentials.store.get('verification_payload');
    expect(stored?.subarray(28).toString()).toBe('criptofolio_vault_ok');

    await expect(useCase.execute(crypto.randomUUID())).resolves.toBeUndefined();
  });
});

describe('UnlockVaultUseCase rememberOnDevice option', () => {
  it('does not touch keyring when rememberOnDevice is omitted or false', async () => {
    const credentials = memoryCredentials();
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    const saveRememberedKey = vi.fn(async () => ({ kind: 'saved' as const }));
    const keyring: IVaultKeyringPort = {
      getRememberedKey: async () => ({ kind: 'not_found' }),
      saveRememberedKey,
      deleteRememberedKey: async () => undefined,
      getStatus: async () => ({ kind: 'not_remembered' }),
    };

    const useCase = new UnlockVaultUseCase(cryptoAdapter, credentials, keyring, cryptoAdapter);

    await useCase.execute('my-vault-password');
    await useCase.execute('my-vault-password', { rememberOnDevice: false });

    expect(saveRememberedKey).not.toHaveBeenCalled();
    expect(cryptoAdapter.isUnlocked()).toBe(true);
  });

  it('saves derived key to keyring and scrubs temporary exported buffer when rememberOnDevice is true', async () => {
    const credentials = memoryCredentials();
    const cryptoAdapter = new AesGcmCryptographyAdapter();

    let savedBytes: Buffer | null = null;
    let exportedTempCopy: Buffer | null = null;
    const exporter: IMasterKeyExporterPort = {
      copyMasterKey: () => {
        exportedTempCopy = cryptoAdapter.copyMasterKey();
        return exportedTempCopy;
      },
    };
    const keyring: IVaultKeyringPort = {
      getRememberedKey: async () => ({ kind: 'not_found' }),
      saveRememberedKey: async (key: Buffer) => {
        savedBytes = Buffer.from(key);
        return { kind: 'saved' };
      },
      deleteRememberedKey: async () => undefined,
      getStatus: async () => ({ kind: 'remembered' }),
    };

    const useCase = new UnlockVaultUseCase(cryptoAdapter, credentials, keyring, exporter);
    await useCase.execute('my-vault-password', { rememberOnDevice: true });

    expect(cryptoAdapter.isUnlocked()).toBe(true);
    expect(savedBytes).not.toBeNull();
    expect(savedBytes!.equals(cryptoAdapter.copyMasterKey()!)).toBe(true);
    expect(exportedTempCopy).not.toBeNull();
    expect(exportedTempCopy!.equals(Buffer.alloc(32, 0))).toBe(true);
  });

  it('still unlocks cleanly and scrubs temp copy when rememberOnDevice is true but keyring is unavailable', async () => {
    const credentials = memoryCredentials();
    const cryptoAdapter = new AesGcmCryptographyAdapter();

    let exportedTempCopy: Buffer | null = null;
    const exporter: IMasterKeyExporterPort = {
      copyMasterKey: () => {
        exportedTempCopy = cryptoAdapter.copyMasterKey();
        return exportedTempCopy;
      },
    };
    const keyring: IVaultKeyringPort = {
      getRememberedKey: async () => ({ kind: 'unavailable', reason: 'keyring_unavailable' }),
      saveRememberedKey: async () => ({ kind: 'unavailable', reason: 'keyring_unavailable' }),
      deleteRememberedKey: async () => undefined,
      getStatus: async () => ({ kind: 'unavailable', reason: 'keyring_unavailable' }),
    };

    const useCase = new UnlockVaultUseCase(cryptoAdapter, credentials, keyring, exporter);
    await expect(
      useCase.execute('my-vault-password', { rememberOnDevice: true }),
    ).resolves.toBeUndefined();

    expect(cryptoAdapter.isUnlocked()).toBe(true);
    expect(exportedTempCopy).not.toBeNull();
    expect(exportedTempCopy!.equals(Buffer.alloc(32, 0))).toBe(true);
  });

  it('never saves to keyring when password verification fails', async () => {
    const credentials = memoryCredentials();
    const cryptoAdapter = new AesGcmCryptographyAdapter();
    const saveRememberedKey = vi.fn(async () => ({ kind: 'saved' as const }));
    const keyring: IVaultKeyringPort = {
      getRememberedKey: async () => ({ kind: 'not_found' }),
      saveRememberedKey,
      deleteRememberedKey: async () => undefined,
      getStatus: async () => ({ kind: 'not_remembered' }),
    };

    const useCase = new UnlockVaultUseCase(cryptoAdapter, credentials, keyring, cryptoAdapter);
    await useCase.execute('right-password');
    cryptoAdapter.lock();

    await expect(
      useCase.execute('wrong-password', { rememberOnDevice: true }),
    ).rejects.toThrow('INVALID_PASSWORD');
    expect(cryptoAdapter.isUnlocked()).toBe(false);
    expect(saveRememberedKey).not.toHaveBeenCalled();
  });
});
