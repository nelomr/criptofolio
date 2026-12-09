import { toast } from 'vue-sonner'
import type { VaultRememberStatus, VaultStatus } from '@criptofolio/shared-types'
import type { I18nPort } from '@/core/domain/ports/I18nPort'
import type {
  IVaultPort,
  VaultSaveKeyResult,
  VaultToggleProviderResult,
} from '@/core/domain/ports/IVaultPort'
import type { VaultProvider } from '@/core/domain/models/VaultEntities'
import type { DemoSessionState } from './DemoSessionState'

export class DemoVaultAdapter implements IVaultPort {
  private readonly state: DemoSessionState
  private readonly i18nPort: I18nPort

  constructor(state: DemoSessionState, i18nPort: I18nPort) {
    this.state = state
    this.i18nPort = i18nPort
  }

  async getVaultStatus(): Promise<VaultStatus> {
    return this.state.getVaultStatus()
  }

  async getProviders(): Promise<VaultProvider[]> {
    return this.state.getVaultProviders()
  }

  async unlockVault(password: string, _rememberOnDevice?: boolean): Promise<void> {
    if (typeof password !== 'string' || password.trim().length === 0) {
      throw new Error('vault.errors.unlock_failed')
    }
    this.state.unlockVault()
  }

  async lockVault(): Promise<void> {
    this.state.lockVault()
  }

  async setRememberOnDevice(remember: boolean): Promise<VaultRememberStatus> {
    if (remember) {
      throw new Error('KEYRING_UNAVAILABLE')
    }
    return { kind: 'unavailable', reason: 'demo_mode' }
  }

  async saveVaultKey(
    service: string,
    _payload: Record<string, string>,
  ): Promise<VaultSaveKeyResult> {
    this.state.saveVaultService(service)
    const notice = this.i18nPort.translate('demo.notice.vaultSimulated')
    toast.info(notice)
    return { message: notice }
  }

  async toggleVaultProvider(
    service: string,
    enabled: boolean,
  ): Promise<VaultToggleProviderResult> {
    const nextEnabled = this.state.toggleVaultService(service, enabled)
    return { enabled: nextEnabled }
  }
}
