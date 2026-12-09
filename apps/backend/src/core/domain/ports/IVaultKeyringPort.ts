import type { VaultRememberStatus } from '@criptofolio/shared-types';

export type VaultKeyringLookupResult =
  | { kind: 'found'; key: Buffer }
  | { kind: 'not_found' }
  | { kind: 'unavailable'; reason: 'keyring_unavailable' };

export type VaultKeyringSaveResult =
  | { kind: 'saved' }
  | { kind: 'unavailable'; reason: 'keyring_unavailable' };

/**
 * IVaultKeyringPort — Domain Port for opt-in OS keyring persistence of the
 * derived 32-byte vault key.
 *
 * Lives in the DOMAIN layer. Implementations MUST NOT fall back to random keys
 * or environment variables when the OS keyring is unavailable.
 */
export interface IVaultKeyringPort {
  getRememberedKey(): Promise<VaultKeyringLookupResult>;
  saveRememberedKey(key: Buffer): Promise<VaultKeyringSaveResult>;
  deleteRememberedKey(): Promise<void>;
  getStatus(): Promise<VaultRememberStatus>;
}
