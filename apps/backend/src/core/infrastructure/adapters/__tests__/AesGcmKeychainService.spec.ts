import { describe, it, expect, vi, afterEach } from 'vitest';

let keyringAvailable = true;
const opened: Array<[string, string]> = [];

vi.mock('@napi-rs/keyring', () => ({
  AsyncEntry: class {
    constructor(service: string, account: string) {
      if (!keyringAvailable) throw new Error('keyring unavailable');
      opened.push([service, account]);
    }
    async getPassword(): Promise<string> {
      return '00'.repeat(32);
    }
    async setPassword(): Promise<void> {}
  },
}));

import { AesGcmCryptographyAdapter } from '../AesGcmCryptographyAdapter.js';

describe('AesGcmCryptographyAdapter keychain entry', () => {
  it('opens the master key under the product service name', async () => {
    await new AesGcmCryptographyAdapter().initialize();
    expect(opened).toEqual([['criptofolio', 'master_key']]);
  });
});

describe('AesGcmCryptographyAdapter env key fallback', () => {
  const NEW_VAR = 'CRIPTOFOLIO_MASTER_KEY';
  const key = Buffer.alloc(32, 7).toString('base64');

  afterEach(() => {
    keyringAvailable = true;
    delete process.env[NEW_VAR];
  });

  it('unlocks from the product variable when the keychain is unavailable', async () => {
    keyringAvailable = false;
    process.env[NEW_VAR] = key;
    const adapter = new AesGcmCryptographyAdapter();
    await adapter.initialize();
    expect(adapter.isUnlocked()).toBe(true);
  });
});

describe('AesGcmCryptographyAdapter buffer hygiene & IMasterKeyExporterPort', () => {
  it('stores a defensive copy in initialize(Buffer) so caller zeroing does not corrupt masterKey', async () => {
    const adapter = new AesGcmCryptographyAdapter();
    const callerKey = Buffer.alloc(32, 0x42);

    await adapter.initialize(callerKey);
    const artifact = await adapter.encrypt(Buffer.from('secret-before-zero', 'utf8'));

    // Caller scrubs its temporary buffer after initialize
    callerKey.fill(0);

    const exported = adapter.copyMasterKey();
    expect(exported).not.toBeNull();
    expect(exported?.equals(Buffer.alloc(32, 0x42))).toBe(true);

    const decrypted = await adapter.decrypt(artifact);
    expect(decrypted.toString('utf8')).toBe('secret-before-zero');
  });

  it('rejects non-32-byte buffers in initialize(Buffer)', async () => {
    const adapter = new AesGcmCryptographyAdapter();
    await expect(adapter.initialize(Buffer.alloc(16, 1))).rejects.toThrow(/32 bytes/i);
    expect(adapter.isUnlocked()).toBe(false);
  });

  it('zeros the previous in-memory masterKey buffer before replacing it on re-initialize', async () => {
    const adapter = new AesGcmCryptographyAdapter();
    await adapter.initialize(Buffer.alloc(32, 0xaa));

    const firstInternalKeyRef = Reflect.get(adapter, 'masterKey') as Buffer;
    expect(firstInternalKeyRef.equals(Buffer.alloc(32, 0xaa))).toBe(true);

    await adapter.initialize(Buffer.alloc(32, 0xbb));

    expect(firstInternalKeyRef.equals(Buffer.alloc(32, 0))).toBe(true);
    expect(adapter.copyMasterKey()?.equals(Buffer.alloc(32, 0xbb))).toBe(true);
  });

  it('returns null from copyMasterKey() when locked and a defensive copy when unlocked', async () => {
    const adapter = new AesGcmCryptographyAdapter();
    expect(adapter.copyMasterKey()).toBeNull();

    await adapter.initialize(Buffer.alloc(32, 0x55));
    const exported = adapter.copyMasterKey();
    expect(exported).not.toBeNull();
    expect(exported?.equals(Buffer.alloc(32, 0x55))).toBe(true);

    // Zeroing the exported copy must not zero the adapter's internal key
    exported?.fill(0);
    expect(adapter.copyMasterKey()?.equals(Buffer.alloc(32, 0x55))).toBe(true);

    adapter.lock();
    expect(adapter.copyMasterKey()).toBeNull();
  });
});
