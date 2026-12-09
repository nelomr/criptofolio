import type { VaultRememberStatus } from '@criptofolio/shared-types';
import type { IVaultPort } from '@/core/domain/ports/IVaultPort';

export class SetVaultRememberUseCase {
  private readonly vaultPort: IVaultPort;

  constructor(vaultPort: IVaultPort) {
    this.vaultPort = vaultPort;
  }

  async execute(remember: boolean): Promise<VaultRememberStatus> {
    return this.vaultPort.setRememberOnDevice(remember);
  }
}
