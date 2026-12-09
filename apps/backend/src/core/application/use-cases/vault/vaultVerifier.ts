import crypto from 'node:crypto';
import type { ICryptographyPort } from '../../../domain/ports/ICryptographyPort.js';
import type { IVaultCredentialsPort } from '../../../domain/ports/IVaultCredentialsPort.js';

export const SALT_METADATA_KEY = 'kdf_salt';
export const VERIFIER_METADATA_KEY = 'verification_payload';
export const EXPECTED_VAULT_VERIFIER = 'criptofolio_vault_ok';

const EXPECTED_VERIFIER_BYTES = Buffer.from(EXPECTED_VAULT_VERIFIER, 'utf8');
const IV_BYTE_LENGTH = 12;
const AUTH_TAG_BYTE_LENGTH = 16;
const HEADER_BYTE_LENGTH = IV_BYTE_LENGTH + AUTH_TAG_BYTE_LENGTH;

export async function createAndStoreVerifier(
  cryptographyPort: ICryptographyPort,
  credentialsPort: IVaultCredentialsPort,
): Promise<void> {
  const plain = Buffer.from(EXPECTED_VAULT_VERIFIER, 'utf8');
  try {
    const artifact = await cryptographyPort.encrypt(plain);
    const serialized = Buffer.concat([artifact.iv, artifact.authTag, artifact.ciphertext]);
    await credentialsPort.setMetadata(VERIFIER_METADATA_KEY, serialized);
  } finally {
    plain.fill(0);
  }
}

export async function verifyVaultPayload(
  cryptographyPort: ICryptographyPort,
  serializedPayload: Buffer,
): Promise<boolean> {
  if (serializedPayload.length <= HEADER_BYTE_LENGTH) {
    return false;
  }

  const iv = serializedPayload.subarray(0, IV_BYTE_LENGTH);
  const authTag = serializedPayload.subarray(IV_BYTE_LENGTH, HEADER_BYTE_LENGTH);
  const ciphertext = serializedPayload.subarray(HEADER_BYTE_LENGTH);

  let decrypted: Buffer | null = null;
  try {
    decrypted = await cryptographyPort.decrypt({ iv, authTag, ciphertext });
    if (decrypted.length !== EXPECTED_VERIFIER_BYTES.length) {
      return false;
    }
    return crypto.timingSafeEqual(decrypted, EXPECTED_VERIFIER_BYTES);
  } catch {
    return false;
  } finally {
    if (decrypted) {
      decrypted.fill(0);
    }
  }
}
