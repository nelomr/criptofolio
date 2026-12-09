import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type KeyringState = {
  available: boolean;
  storedPassword: string | undefined;
  throwNoEntryOnMissing: boolean;
  opened: Array<[string, string]>;
  getCalls: number;
  setCalls: number;
  deleteCalls: number;
};

const mockState: KeyringState = {
  available: true,
  storedPassword: undefined,
  throwNoEntryOnMissing: false,
  opened: [],
  getCalls: 0,
  setCalls: 0,
  deleteCalls: 0,
};

vi.mock('@napi-rs/keyring', () => ({
  AsyncEntry: class {
    constructor(service: string, account: string) {
      mockState.opened.push([service, account]);
      if (!mockState.available) {
        throw new Error('Platform secure storage failure: keyring daemon unavailable');
      }
    }

    async getPassword(): Promise<string | undefined> {
      mockState.getCalls += 1;
      if (!mockState.available) {
        throw new Error('Platform secure storage failure: Keychain locked');
      }
      if (mockState.storedPassword === undefined) {
        if (mockState.throwNoEntryOnMissing) {
          throw new Error('No matching entry found in secure storage');
        }
        return undefined;
      }
      return mockState.storedPassword;
    }

    async setPassword(password: string): Promise<void> {
      mockState.setCalls += 1;
      if (!mockState.available) {
        throw new Error('Platform secure storage failure: write denied');
      }
      mockState.storedPassword = password;
    }

    async deletePassword(): Promise<void> {
      mockState.deleteCalls += 1;
      if (!mockState.available) {
        throw new Error('Platform secure storage failure: delete denied');
      }
      if (mockState.storedPassword === undefined && mockState.throwNoEntryOnMissing) {
        throw new Error('No matching entry found in secure storage');
      }
      mockState.storedPassword = undefined;
    }

    async deleteCredential(): Promise<boolean> {
      await this.deletePassword();
      return true;
    }
  },
}));

import { bffLogger } from '../../../utils/logger.js';
import {
  OsVaultKeyringAdapter,
  DisabledVaultKeyringAdapter,
} from '../OsVaultKeyringAdapter.js';

describe('OsVaultKeyringAdapter', () => {
  beforeEach(() => {
    mockState.available = true;
    mockState.storedPassword = undefined;
    mockState.throwNoEntryOnMissing = false;
    mockState.opened = [];
    mockState.getCalls = 0;
    mockState.setCalls = 0;
    mockState.deleteCalls = 0;
  });

  afterEach(() => {
    delete process.env.CRIPTOFOLIO_MASTER_KEY;
    vi.restoreAllMocks();
  });

  it('saves and retrieves a base64 32-byte derived key under criptofolio / vault_derived_key', async () => {
    const adapter = new OsVaultKeyringAdapter();
    const rawKey = Buffer.alloc(32, 0x3c);

    const saveResult = await adapter.saveRememberedKey(rawKey);
    expect(saveResult).toEqual({ kind: 'saved' });
    expect(mockState.opened).toEqual([['criptofolio', 'vault_derived_key']]);
    expect(mockState.storedPassword).toBe(rawKey.toString('base64'));

    const lookup = await adapter.getRememberedKey();
    expect(lookup.kind).toBe('found');
    if (lookup.kind === 'found') {
      expect(lookup.key.equals(rawKey)).toBe(true);
    }
  });

  it('rejects non-32-byte keys in saveRememberedKey', async () => {
    const adapter = new OsVaultKeyringAdapter();
    await expect(adapter.saveRememberedKey(Buffer.alloc(16, 1))).rejects.toThrow(/32 bytes/i);
    expect(mockState.setCalls).toBe(0);
  });

  it('returns not_found when entry is undefined or throws NoEntry', async () => {
    const adapter = new OsVaultKeyringAdapter();
    expect(await adapter.getRememberedKey()).toEqual({ kind: 'not_found' });

    mockState.throwNoEntryOnMissing = true;
    const secondAdapter = new OsVaultKeyringAdapter();
    expect(await secondAdapter.getRememberedKey()).toEqual({ kind: 'not_found' });
  });

  it('deletes malformed or wrong-length stored entries and returns not_found', async () => {
    const warnSpy = vi.spyOn(bffLogger, 'warn').mockImplementation(() => undefined);
    mockState.storedPassword = Buffer.alloc(16, 0x11).toString('base64');

    const adapter = new OsVaultKeyringAdapter();
    const result = await adapter.getRememberedKey();

    expect(result).toEqual({ kind: 'not_found' });
    expect(mockState.deleteCalls).toBe(1);
    expect(mockState.storedPassword).toBeUndefined();
    expect(await adapter.getStatus()).toEqual({ kind: 'not_remembered' });
    expect(warnSpy).toHaveBeenCalled();
  });

  it('reports unavailable with zero env or random fallback when OS keyring fails', async () => {
    const warnSpy = vi.spyOn(bffLogger, 'warn').mockImplementation(() => undefined);
    mockState.available = false;
    process.env.CRIPTOFOLIO_MASTER_KEY = Buffer.alloc(32, 0x99).toString('base64');

    const adapter = new OsVaultKeyringAdapter();

    expect(await adapter.getRememberedKey()).toEqual({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    expect(await adapter.saveRememberedKey(Buffer.alloc(32, 0x12))).toEqual({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    await expect(adapter.deleteRememberedKey()).resolves.toBeUndefined();
    expect(await adapter.getStatus()).toEqual({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    expect(warnSpy).toHaveBeenCalled();
  });

  it('treats deleteRememberedKey as idempotent when NoEntry is thrown', async () => {
    mockState.throwNoEntryOnMissing = true;
    const adapter = new OsVaultKeyringAdapter();

    await expect(adapter.deleteRememberedKey()).resolves.toBeUndefined();
    expect(await adapter.getStatus()).toEqual({ kind: 'not_remembered' });
  });

  it('caches probed status to avoid repeated Keychain IPC and updates cache on save/delete', async () => {
    const adapter = new OsVaultKeyringAdapter();

    expect(await adapter.getStatus()).toEqual({ kind: 'not_remembered' });
    expect(await adapter.getStatus()).toEqual({ kind: 'not_remembered' });
    expect(mockState.getCalls).toBe(1);

    await adapter.saveRememberedKey(Buffer.alloc(32, 0x77));
    expect(await adapter.getStatus()).toEqual({ kind: 'remembered' });
    expect(mockState.getCalls).toBe(1);

    await adapter.deleteRememberedKey();
    expect(await adapter.getStatus()).toEqual({ kind: 'not_remembered' });
    expect(mockState.getCalls).toBe(1);
  });
});

describe('DisabledVaultKeyringAdapter', () => {
  it('always returns unavailable without touching @napi-rs/keyring', async () => {
    mockState.opened = [];
    const disabled = new DisabledVaultKeyringAdapter();

    expect(await disabled.getRememberedKey()).toEqual({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    expect(await disabled.saveRememberedKey(Buffer.alloc(32, 1))).toEqual({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    await expect(disabled.deleteRememberedKey()).resolves.toBeUndefined();
    expect(await disabled.getStatus()).toEqual({
      kind: 'unavailable',
      reason: 'keyring_unavailable',
    });
    expect(mockState.opened).toEqual([]);
  });
});
