import type { VaultRememberStatus } from '@criptofolio/shared-types';
import type { ICryptographyPort } from '../../../domain/ports/ICryptographyPort.js';
import type { IMasterKeyExporterPort } from '../../../domain/ports/IMasterKeyExporterPort.js';
import type {
  IVaultKeyringPort,
  VaultKeyringSaveResult,
} from '../../../domain/ports/IVaultKeyringPort.js';

export class SetVaultRememberUseCase {
  private readonly cryptographyPort: ICryptographyPort;
  private readonly masterKeyExporter: IMasterKeyExporterPort;
  private readonly keyringPort: IVaultKeyringPort;

  constructor(
    cryptographyPort: ICryptographyPort,
    masterKeyExporter: IMasterKeyExporterPort,
    keyringPort: IVaultKeyringPort,
  ) {
    this.cryptographyPort = cryptographyPort;
    this.masterKeyExporter = masterKeyExporter;
    this.keyringPort = keyringPort;
  }

  public async execute(remember: boolean): Promise<VaultRememberStatus> {
    if (!this.cryptographyPort.isUnlocked()) {
      throw new Error('VAULT_LOCKED');
    }

    if (remember) {
      const copy = this.masterKeyExporter.copyMasterKey();
      if (!copy) {
        throw new Error('VAULT_LOCKED');
      }

      let saveResult: VaultKeyringSaveResult;
      try {
        saveResult = await this.keyringPort.saveRememberedKey(copy);
      } finally {
        copy.fill(0);
      }

      if (saveResult.kind === 'unavailable') {
        throw new Error('KEYRING_UNAVAILABLE');
      }

      return this.keyringPort.getStatus();
    }

    await this.keyringPort.deleteRememberedKey();
    return this.keyringPort.getStatus();
  }
}
