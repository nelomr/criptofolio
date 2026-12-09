import crypto from 'node:crypto';
import { promisify } from 'node:util';
import type { ICryptographyPort, EncryptedArtifact } from '../../domain/ports/ICryptographyPort.js';
import type { IMasterKeyExporterPort } from '../../domain/ports/IMasterKeyExporterPort.js';
import { bffLogger } from '../../utils/logger.js';

const scryptAsync = promisify(crypto.scrypt);
const MASTER_KEY_BYTE_LENGTH = 32;

/**
 * AesGcmCryptographyAdapter — Infrastructure adapter implementing ICryptographyPort
 * and IMasterKeyExporterPort.
 *
 * Uses AES-256-GCM for symmetric encryption. Stores defensive Buffer copies and
 * scrubs any prior in-memory masterKey bytes before replacement or lock.
 */
export class AesGcmCryptographyAdapter implements ICryptographyPort, IMasterKeyExporterPort {
  private readonly algorithm = 'aes-256-gcm';
  private masterKey: Buffer | null = null;

  private setMasterKey(nextKey: Buffer): void {
    if (this.masterKey) {
      this.masterKey.fill(0);
    }
    this.masterKey = nextKey;
  }

  public async initialize(passwordOrKey?: Buffer | string, salt?: Buffer): Promise<void> {
    if (passwordOrKey !== undefined) {
      if (typeof passwordOrKey === 'string') {
        if (!salt) {
          throw new Error('Salt is required for password-based key derivation');
        }
        const derived = (await scryptAsync(passwordOrKey, salt, MASTER_KEY_BYTE_LENGTH)) as Buffer;
        this.setMasterKey(derived);
      } else {
        if (passwordOrKey.length !== MASTER_KEY_BYTE_LENGTH) {
          throw new Error(`Master key buffer must be ${MASTER_KEY_BYTE_LENGTH} bytes`);
        }
        this.setMasterKey(Buffer.from(passwordOrKey));
      }
      return;
    }

    try {
      const { AsyncEntry } = await import('@napi-rs/keyring');
      const entry = new AsyncEntry('criptofolio', 'master_key');
      let keyHex: string | undefined;
      try {
        keyHex = await entry.getPassword();
      } catch (_e) {
        keyHex = undefined;
      }

      if (!keyHex) {
        keyHex = crypto.randomBytes(MASTER_KEY_BYTE_LENGTH).toString('hex');
        await entry.setPassword(keyHex);
      }
      this.setMasterKey(Buffer.from(keyHex, 'hex'));
    } catch (e) {
      bffLogger.warn({ err: e }, '[Vault] Keytar unavailable, falling back to environment variables.');
      const envKey = process.env.CRIPTOFOLIO_MASTER_KEY;
      if (envKey) {
        this.setMasterKey(Buffer.from(envKey, 'base64'));
      } else {
        throw new Error('VAULT_LOCKED');
      }
    }
  }

  public copyMasterKey(): Buffer | null {
    if (!this.masterKey) {
      return null;
    }
    return Buffer.from(this.masterKey);
  }

  public isUnlocked(): boolean {
    return this.masterKey !== null;
  }

  public lock(): void {
    if (this.masterKey) {
      this.masterKey.fill(0);
      this.masterKey = null;
    }
  }

  public async encrypt(plainPayload: Buffer): Promise<EncryptedArtifact> {
    if (!this.masterKey) throw new Error('VAULT_LOCKED');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(this.algorithm, this.masterKey, iv);

    const encrypted = Buffer.concat([cipher.update(plainPayload), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Securely clear the plaintext buffer from memory
    plainPayload.fill(0);

    return { ciphertext: encrypted, iv, authTag };
  }

  public async decrypt(artifact: EncryptedArtifact): Promise<Buffer> {
    if (!this.masterKey) throw new Error('VAULT_LOCKED');
    const decipher = crypto.createDecipheriv(this.algorithm, this.masterKey, artifact.iv);
    decipher.setAuthTag(artifact.authTag);

    return Buffer.concat([decipher.update(artifact.ciphertext), decipher.final()]);
  }
}
