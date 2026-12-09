import type { VaultRememberStatus } from '@criptofolio/shared-types';
import type {
  IVaultKeyringPort,
  VaultKeyringLookupResult,
  VaultKeyringSaveResult,
} from '../../domain/ports/IVaultKeyringPort.js';
import { bffLogger } from '../../utils/logger.js';

export const VAULT_KEYRING_SERVICE = 'criptofolio';
export const VAULT_DERIVED_KEY_ACCOUNT = 'vault_derived_key';
const MASTER_KEY_BYTE_LENGTH = 32;
const STRICT_BASE64_REGEX = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

const UNAVAILABLE_STATUS = {
  kind: 'unavailable',
  reason: 'keyring_unavailable',
} as const;

function isNoEntryError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === 'object' && (error as { code?: unknown }).code === 'NoEntry') {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /\bNoEntry\b|no matching entry|entry not found|errSecItemNotFound/i.test(message);
}

/**
 * OsVaultKeyringAdapter — Native OS keyring implementation of IVaultKeyringPort
 * backed by @napi-rs/keyring under ('criptofolio', 'vault_derived_key').
 *
 * Caches probed status in memory and updates it on save/delete so repeated
 * GET /vault/status requests avoid redundant Keychain IPC calls.
 * Never falls back to random keys or environment variables.
 */
export class OsVaultKeyringAdapter implements IVaultKeyringPort {
  private cachedStatus: VaultRememberStatus | null = null;
  private probeInFlight: Promise<VaultRememberStatus> | null = null;

  public async getRememberedKey(): Promise<VaultKeyringLookupResult> {
    let entry: {
      getPassword: () => Promise<string | undefined>;
    };

    try {
      const { AsyncEntry } = await import('@napi-rs/keyring');
      entry = new AsyncEntry(VAULT_KEYRING_SERVICE, VAULT_DERIVED_KEY_ACCOUNT);
    } catch (err) {
      bffLogger.warn({ err }, '[Vault] OS keyring unavailable while opening vault_derived_key');
      this.cachedStatus = UNAVAILABLE_STATUS;
      return UNAVAILABLE_STATUS;
    }

    let encoded: string | undefined;
    try {
      encoded = await entry.getPassword();
    } catch (err) {
      if (isNoEntryError(err)) {
        this.cachedStatus = { kind: 'not_remembered' };
        return { kind: 'not_found' };
      }
      bffLogger.warn({ err }, '[Vault] OS keyring unavailable while reading vault_derived_key');
      this.cachedStatus = UNAVAILABLE_STATUS;
      return UNAVAILABLE_STATUS;
    }

    if (!encoded) {
      this.cachedStatus = { kind: 'not_remembered' };
      return { kind: 'not_found' };
    }

    const trimmed = encoded.trim();
    if (!STRICT_BASE64_REGEX.test(trimmed)) {
      bffLogger.warn('[Vault] Malformed base64 in vault_derived_key keyring entry; deleting entry');
      await this.deleteRememberedKey();
      return this.cachedStatus?.kind === 'unavailable' ? UNAVAILABLE_STATUS : { kind: 'not_found' };
    }

    const decoded = Buffer.from(trimmed, 'base64');
    if (decoded.length !== MASTER_KEY_BYTE_LENGTH) {
      decoded.fill(0);
      bffLogger.warn(
        { byteLength: decoded.length },
        '[Vault] Invalid byte length in vault_derived_key keyring entry; deleting entry',
      );
      await this.deleteRememberedKey();
      return this.cachedStatus?.kind === 'unavailable' ? UNAVAILABLE_STATUS : { kind: 'not_found' };
    }

    this.cachedStatus = { kind: 'remembered' };
    return { kind: 'found', key: decoded };
  }

  public async saveRememberedKey(key: Buffer): Promise<VaultKeyringSaveResult> {
    if (key.length !== MASTER_KEY_BYTE_LENGTH) {
      throw new Error(`Remembered vault key must be ${MASTER_KEY_BYTE_LENGTH} bytes`);
    }

    try {
      const { AsyncEntry } = await import('@napi-rs/keyring');
      const entry = new AsyncEntry(VAULT_KEYRING_SERVICE, VAULT_DERIVED_KEY_ACCOUNT);
      await entry.setPassword(key.toString('base64'));
      this.cachedStatus = { kind: 'remembered' };
      return { kind: 'saved' };
    } catch (err) {
      bffLogger.warn({ err }, '[Vault] OS keyring unavailable while saving vault_derived_key');
      this.cachedStatus = UNAVAILABLE_STATUS;
      return UNAVAILABLE_STATUS;
    }
  }

  public async deleteRememberedKey(): Promise<void> {
    let entry: {
      deletePassword?: () => Promise<unknown>;
      deleteCredential?: () => Promise<boolean>;
    };

    try {
      const { AsyncEntry } = await import('@napi-rs/keyring');
      entry = new AsyncEntry(VAULT_KEYRING_SERVICE, VAULT_DERIVED_KEY_ACCOUNT);
    } catch (err) {
      bffLogger.warn({ err }, '[Vault] OS keyring unavailable while opening vault_derived_key for delete');
      this.cachedStatus = UNAVAILABLE_STATUS;
      return;
    }

    try {
      if (typeof entry.deletePassword === 'function') {
        await entry.deletePassword();
      } else if (typeof entry.deleteCredential === 'function') {
        await entry.deleteCredential();
      }
      this.cachedStatus = { kind: 'not_remembered' };
    } catch (err) {
      if (isNoEntryError(err)) {
        this.cachedStatus = { kind: 'not_remembered' };
        return;
      }
      bffLogger.warn({ err }, '[Vault] OS keyring unavailable while deleting vault_derived_key');
      this.cachedStatus = UNAVAILABLE_STATUS;
    }
  }

  public async getStatus(): Promise<VaultRememberStatus> {
    if (this.cachedStatus !== null) {
      return this.cachedStatus;
    }

    if (!this.probeInFlight) {
      this.probeInFlight = (async (): Promise<VaultRememberStatus> => {
        const result = await this.getRememberedKey();
        if (result.kind === 'found') {
          result.key.fill(0);
        }
        return this.cachedStatus ?? UNAVAILABLE_STATUS;
      })().finally(() => {
        this.probeInFlight = null;
      });
    }

    return this.probeInFlight;
  }
}

/**
 * DisabledVaultKeyringAdapter — Isolated IVaultKeyringPort adapter for MOCK_MODE=true
 * and deterministic environments that must never touch the host OS Keychain.
 */
export class DisabledVaultKeyringAdapter implements IVaultKeyringPort {
  public async getRememberedKey(): Promise<VaultKeyringLookupResult> {
    return UNAVAILABLE_STATUS;
  }

  public async saveRememberedKey(_key: Buffer): Promise<VaultKeyringSaveResult> {
    return UNAVAILABLE_STATUS;
  }

  public async deleteRememberedKey(): Promise<void> {
    // Isolated no-op
  }

  public async getStatus(): Promise<VaultRememberStatus> {
    return UNAVAILABLE_STATUS;
  }
}
