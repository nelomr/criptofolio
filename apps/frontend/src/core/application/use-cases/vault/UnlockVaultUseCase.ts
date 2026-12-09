import type { IVaultPort } from '@/core/domain/ports/IVaultPort';

export class UnlockVaultUseCase {
  private readonly vaultPort: IVaultPort;

  constructor(vaultPort: IVaultPort) {
    this.vaultPort = vaultPort;
  }

  async execute(password: string, rememberOnDevice?: boolean): Promise<void> {
    await this.vaultPort.unlockVault(password, rememberOnDevice);
  }
}
