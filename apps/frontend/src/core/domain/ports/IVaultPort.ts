import type { VaultRememberStatus, VaultStatus } from '@criptofolio/shared-types';
import type { VaultProvider } from '../models/VaultEntities';

export type { VaultRememberStatus, VaultStatus };
export type VaultStatusResponse = VaultStatus;

/**
 * These describe only the successful outcome. A failed vault operation reaches the caller as a
 * thrown error carrying the backend's reason, never as a `success: false` value — so a union with
 * a failure arm would describe a shape the adapter cannot return.
 */
export interface VaultSaveKeyResult {
  readonly message: string;
}

export interface VaultToggleProviderResult {
  readonly enabled: boolean;
}

export interface IVaultPort {
  getVaultStatus(): Promise<VaultStatus>;
  getProviders(): Promise<VaultProvider[]>;
  unlockVault(password: string, rememberOnDevice?: boolean): Promise<void>;
  lockVault(): Promise<void>;
  setRememberOnDevice(remember: boolean): Promise<VaultRememberStatus>;
  saveVaultKey(service: string, payload: Record<string, string>): Promise<VaultSaveKeyResult>;
  toggleVaultProvider(service: string, enabled: boolean): Promise<VaultToggleProviderResult>;
}
