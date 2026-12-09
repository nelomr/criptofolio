import type { ICryptographyPort } from '../../../domain/ports/ICryptographyPort.js';
import type { IVaultCredentialsPort } from '../../../domain/ports/IVaultCredentialsPort.js';
import type { IVaultKeyringPort } from '../../../domain/ports/IVaultKeyringPort.js';
import { VERIFIER_METADATA_KEY, verifyVaultPayload } from './vaultVerifier.js';

const EXPECTED_KEY_BYTE_LENGTH = 32;

export interface RestoreVaultResult {
  restored: boolean;
}

export class RestoreVaultFromKeyringUseCase {
  private readonly cryptographyPort: ICryptographyPort;
  private readonly credentialsPort: IVaultCredentialsPort;
  private readonly keyringPort: IVaultKeyringPort;

  constructor(
    cryptographyPort: ICryptographyPort,
    credentialsPort: IVaultCredentialsPort,
    keyringPort: IVaultKeyringPort,
  ) {
    this.cryptographyPort = cryptographyPort;
    this.credentialsPort = credentialsPort;
    this.keyringPort = keyringPort;
  }

  public async execute(): Promise<RestoreVaultResult> {
    try {
      const lookup = await this.keyringPort.getRememberedKey();
      if (lookup.kind !== 'found') {
        return { restored: false };
      }

      const key = lookup.key;
      try {
        if (key.length !== EXPECTED_KEY_BYTE_LENGTH) {
          this.cryptographyPort.lock();
          await this.keyringPort.deleteRememberedKey();
          return { restored: false };
        }

        // Boot restore MUST NEVER retroactively create a missing verification_payload.
        const verifierPayload = await this.credentialsPort.getMetadata(VERIFIER_METADATA_KEY);
        if (!verifierPayload) {
          this.cryptographyPort.lock();
          await this.keyringPort.deleteRememberedKey();
          return { restored: false };
        }

        try {
          await this.cryptographyPort.initialize(key);
        } catch {
          this.cryptographyPort.lock();
          await this.keyringPort.deleteRememberedKey();
          return { restored: false };
        }

        const isValid = await verifyVaultPayload(this.cryptographyPort, verifierPayload);
        if (!isValid) {
          this.cryptographyPort.lock();
          await this.keyringPort.deleteRememberedKey();
          return { restored: false };
        }

        return { restored: true };
      } finally {
        key.fill(0);
      }
    } catch {
      this.cryptographyPort.lock();
      return { restored: false };
    }
  }
}
