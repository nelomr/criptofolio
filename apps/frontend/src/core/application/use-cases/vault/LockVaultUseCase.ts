import type { IVaultPort } from '@/core/domain/ports/IVaultPort';

export class LockVaultUseCase {
  private readonly vaultPort: IVaultPort;

  constructor(vaultPort: IVaultPort) {
    this.vaultPort = vaultPort;
  }

  async execute(): Promise<void> {
    await this.vaultPort.lockVault();
  }
}
