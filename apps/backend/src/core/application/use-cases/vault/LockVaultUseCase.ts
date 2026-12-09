import type { VaultRememberStatus } from '@criptofolio/shared-types';
import type { ICryptographyPort } from '../../../domain/ports/ICryptographyPort.js';
import type { IVaultKeyringPort } from '../../../domain/ports/IVaultKeyringPort.js';

export class LockVaultUseCase {
  private readonly cryptographyPort: ICryptographyPort;
  private readonly keyringPort: IVaultKeyringPort;

  constructor(cryptographyPort: ICryptographyPort, keyringPort: IVaultKeyringPort) {
    this.cryptographyPort = cryptographyPort;
    this.keyringPort = keyringPort;
  }

  public async execute(): Promise<VaultRememberStatus> {
    this.cryptographyPort.lock();
    await this.keyringPort.deleteRememberedKey();
    return this.keyringPort.getStatus();
  }
}
