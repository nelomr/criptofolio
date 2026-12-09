import crypto from 'node:crypto';
import type { ICryptographyPort } from '../../../domain/ports/ICryptographyPort.js';
import type { IMasterKeyExporterPort } from '../../../domain/ports/IMasterKeyExporterPort.js';
import type { IVaultCredentialsPort } from '../../../domain/ports/IVaultCredentialsPort.js';
import type { IVaultKeyringPort } from '../../../domain/ports/IVaultKeyringPort.js';
import {
  SALT_METADATA_KEY,
  VERIFIER_METADATA_KEY,
  createAndStoreVerifier,
  verifyVaultPayload,
} from './vaultVerifier.js';

export interface UnlockVaultOptions {
  rememberOnDevice?: boolean;
}

export class UnlockVaultUseCase {
  private readonly cryptographyPort: ICryptographyPort;
  private readonly credentialsPort: IVaultCredentialsPort;
  private readonly keyringPort?: IVaultKeyringPort;
  private readonly masterKeyExporter?: IMasterKeyExporterPort;

  constructor(
    cryptographyPort: ICryptographyPort,
    credentialsPort: IVaultCredentialsPort,
    keyringPort?: IVaultKeyringPort,
    masterKeyExporter?: IMasterKeyExporterPort,
  ) {
    this.cryptographyPort = cryptographyPort;
    this.credentialsPort = credentialsPort;
    this.keyringPort = keyringPort;
    this.masterKeyExporter = masterKeyExporter;
  }

  public async execute(password: string, options?: UnlockVaultOptions): Promise<void> {
    let salt = await this.credentialsPort.getMetadata(SALT_METADATA_KEY);
    const isFirstRun = !salt;

    if (!salt) {
      salt = crypto.randomBytes(16);
      await this.credentialsPort.setMetadata(SALT_METADATA_KEY, salt);
    }

    await this.cryptographyPort.initialize(password, salt);

    if (isFirstRun) {
      await createAndStoreVerifier(this.cryptographyPort, this.credentialsPort);
    } else {
      const verifierPayload = await this.credentialsPort.getMetadata(VERIFIER_METADATA_KEY);
      if (!verifierPayload) {
        await createAndStoreVerifier(this.cryptographyPort, this.credentialsPort);
      } else {
        const isValid = await verifyVaultPayload(this.cryptographyPort, verifierPayload);
        if (!isValid) {
          this.cryptographyPort.lock();
          throw new Error('INVALID_PASSWORD');
        }
      }
    }

    if (options?.rememberOnDevice === true && this.keyringPort && this.masterKeyExporter) {
      const keyCopy = this.masterKeyExporter.copyMasterKey();
      if (keyCopy) {
        try {
          await this.keyringPort.saveRememberedKey(keyCopy);
        } catch {
          // Unlock succeeds even if OS keyring persistence fails unexpectedly.
        } finally {
          keyCopy.fill(0);
        }
      }
    }
  }
}
