/**
 * IMasterKeyExporterPort — Narrow sibling port for exporting a defensive copy
 * of the in-memory derived master key while the vault is unlocked.
 *
 * Kept separate from ICryptographyPort so existing cryptography consumers and
 * advisor test stubs remain untouched.
 * Callers MUST scrub any returned Buffer with `.fill(0)` once finished.
 */
export interface IMasterKeyExporterPort {
  copyMasterKey(): Buffer | null;
}
