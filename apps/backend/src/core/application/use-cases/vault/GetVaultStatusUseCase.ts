import type { VaultRememberStatus, VaultStatus } from '@criptofolio/shared-types';
import type { ICryptographyPort } from '../../../domain/ports/ICryptographyPort.js';
import type { IVaultCredentialsPort } from '../../../domain/ports/IVaultCredentialsPort.js';
import type { IVaultKeyringPort } from '../../../domain/ports/IVaultKeyringPort.js';

export type { VaultStatus } from '@criptofolio/shared-types';

const DEFAULT_UNAVAILABLE_STATUS: VaultRememberStatus = {
  kind: 'unavailable',
  reason: 'keyring_unavailable',
};

export class GetVaultStatusUseCase {
  private readonly cryptographyPort: ICryptographyPort;
  private readonly credentialsPort: IVaultCredentialsPort;
  private readonly keyringPort?: IVaultKeyringPort;

  constructor(
    cryptographyPort: ICryptographyPort,
    credentialsPort: IVaultCredentialsPort,
    keyringPort?: IVaultKeyringPort,
  ) {
    this.cryptographyPort = cryptographyPort;
    this.credentialsPort = credentialsPort;
    this.keyringPort = keyringPort;
  }

  public async execute(): Promise<VaultStatus> {
    const isUnlocked = this.cryptographyPort.isUnlocked();
    const rememberOnDevice = this.keyringPort
      ? await this.keyringPort.getStatus()
      : DEFAULT_UNAVAILABLE_STATUS;

    if (!isUnlocked) {
      return {
        isUnlocked: false,
        configuredServices: [],
        enabledServices: [],
        rememberOnDevice,
      };
    }

    const configuredServices = await this.credentialsPort.getConfiguredServices();
    const enabledServices = await this.credentialsPort.getEnabledServices();
    return {
      isUnlocked: true,
      configuredServices,
      enabledServices,
      rememberOnDevice,
    };
  }
}
