import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import {
  AI_PROVIDER_IDS as SHARED_AI_PROVIDER_IDS,
  type VaultRememberStatus,
} from '@criptofolio/shared-types';
import { NodeSqliteAdapter, closeLedgerDb } from '@criptofolio/database';
import credentialsApi, { createCredentialsApi } from '../credentials.js';
import { container } from '../../di/container.js';
import { StoreServiceCredentialUseCase } from '../../../application/use-cases/vault/StoreServiceCredentialUseCase.js';
import { AesGcmCryptographyAdapter } from '../../adapters/AesGcmCryptographyAdapter.js';
import { SqliteVaultPortAdapter } from '../../adapters/SqliteVaultPortAdapter.js';
import { DisabledVaultKeyringAdapter } from '../../adapters/OsVaultKeyringAdapter.js';
import type {
  IVaultKeyringPort,
  VaultKeyringLookupResult,
  VaultKeyringSaveResult,
} from '../../../domain/ports/IVaultKeyringPort.js';

vi.mock('../../di/container', async () => {
  const { GetAvailableProvidersUseCase } = await import(
    '../../../application/use-cases/vault/GetAvailableProvidersUseCase.js'
  );
  return {
    container: {
      unlockVaultUseCase: { execute: vi.fn() },
      lockVaultUseCase: { execute: vi.fn() },
      setVaultRememberUseCase: { execute: vi.fn() },
      getVaultStatusUseCase: { execute: vi.fn() },
      getAvailableProvidersUseCase: new GetAvailableProvidersUseCase(),
      storeServiceCredentialUseCase: { execute: vi.fn() },
      toggleVaultProviderUseCase: { execute: vi.fn() },
    },
  };
});

class InMemoryVaultKeyringPort implements IVaultKeyringPort {
  public storedKey: Buffer | null = null;
  public unavailable: boolean;

  constructor(options?: { unavailable?: boolean }) {
    this.unavailable = options?.unavailable ?? false;
  }

  public async getRememberedKey(): Promise<VaultKeyringLookupResult> {
    if (this.unavailable) {
      return { kind: 'unavailable', reason: 'keyring_unavailable' };
    }
    if (!this.storedKey) {
      return { kind: 'not_found' };
    }
    return { kind: 'found', key: Buffer.from(this.storedKey) };
  }

  public async saveRememberedKey(key: Buffer): Promise<VaultKeyringSaveResult> {
    if (this.unavailable) {
      return { kind: 'unavailable', reason: 'keyring_unavailable' };
    }
    if (this.storedKey) {
      this.storedKey.fill(0);
    }
    this.storedKey = Buffer.from(key);
    return { kind: 'saved' };
  }

  public async deleteRememberedKey(): Promise<void> {
    if (this.storedKey) {
      this.storedKey.fill(0);
      this.storedKey = null;
    }
  }

  public async getStatus(): Promise<VaultRememberStatus> {
    if (this.unavailable) {
      return { kind: 'unavailable', reason: 'keyring_unavailable' };
    }
    return this.storedKey ? { kind: 'remembered' } : { kind: 'not_remembered' };
  }
}

const AI_PROVIDER_IDS = ['openai', 'anthropic', 'google', 'opencode', 'ollama', 'ollama-cloud'];

describe('Credentials API — vault registry (AI providers)', () => {
  const app = new Hono().route('/api/credentials', credentialsApi);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers exactly the six Phase 0 AI providers', async () => {
    const res = await app.request('/api/credentials/vault/providers');
    const providers = (await res.json()) as Array<{ id: string; category: { kind: string } }>;

    const aiProviders = providers.filter((p) => p.category.kind === 'ai-model');
    expect(aiProviders.map((p) => p.id).sort()).toEqual([...AI_PROVIDER_IDS].sort());
  });

  it('accepts an AI provider id through the existing encrypted credentials path', async () => {
    const res = await app.request('/api/credentials/vault/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: { apiKey: 'sk-test-key' } }),
    });

    expect(res.status).toBe(200);
    expect(container.storeServiceCredentialUseCase.execute).toHaveBeenCalledWith('openai', {
      apiKey: 'sk-test-key',
    });
  });

  it('still rejects an unregistered AI id with UNKNOWN_PROVIDER', async () => {
    const res = await app.request('/api/credentials/vault/not-a-real-ai-provider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: { apiKey: 'sk-test-key' } }),
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false, error: 'UNKNOWN_PROVIDER' });
  });

  it('filtering the registry on category.kind === "ai-model" matches no exchange or market-data provider', async () => {
    const res = await app.request('/api/credentials/vault/providers');
    const providers = (await res.json()) as Array<{ id: string; category: { kind: string } }>;

    const aiProviderIds = new Set(
      providers.filter((p) => p.category.kind === 'ai-model').map((p) => p.id),
    );
    const nonAiProviders = providers.filter((p) => p.category.kind !== 'ai-model');

    expect(nonAiProviders.every((p) => !aiProviderIds.has(p.id))).toBe(true);
    expect(nonAiProviders.length).toBeGreaterThan(0);
  });

  it('registers exactly the shared-types AI_PROVIDER_IDS set — a provider can never be selectable in a chain yet unable to hold a credential', async () => {
    const res = await app.request('/api/credentials/vault/providers');
    const providers = (await res.json()) as Array<{ id: string; category: { kind: string } }>;

    const registryAiIds = providers
      .filter((p) => p.category.kind === 'ai-model')
      .map((p) => p.id)
      .sort();

    expect(registryAiIds).toEqual([...SHARED_AI_PROVIDER_IDS].sort());
  });
  describe('through the real encrypted vault path', () => {
    const API_KEY = 'sk-plaintext-marker-7f3a';
    let db: NodeSqliteAdapter;
    let cryptography: AesGcmCryptographyAdapter;

    async function schemaSnapshot(): Promise<string[]> {
      const rows = await db.queryMany<{ name: string; sql: string }>(
        "SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY name",
      );
      return rows.map((r) => `${r.name}:${r.sql}`);
    }

    beforeEach(async () => {
      db = new NodeSqliteAdapter();
      await db.initialize();
      cryptography = new AesGcmCryptographyAdapter();
      await cryptography.initialize(Buffer.alloc(32, 7));
      const store = new StoreServiceCredentialUseCase(cryptography, new SqliteVaultPortAdapter(db));
      vi.mocked(container.storeServiceCredentialUseCase.execute).mockImplementation((service, payload) =>
        store.execute(service, payload),
      );
    });

    it('stores an AI provider key encrypted in system_credentials under its service_identifier, without altering the schema', async () => {
      const schemaBefore = await schemaSnapshot();

      const res = await app.request('/api/credentials/vault/openai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload: { apiKey: API_KEY } }),
      });
      expect(res.status).toBe(200);

      const rows = await db.queryMany<{
        service_identifier: string;
        ciphertext: Uint8Array;
        initialization_vector: Uint8Array;
        authentication_tag: Uint8Array;
      }>('SELECT service_identifier, ciphertext, initialization_vector, authentication_tag FROM system_credentials');
      expect(rows.map((r) => r.service_identifier)).toEqual(['openai']);

      const [row] = rows;
      const stored = Buffer.from(row?.ciphertext ?? []);
      expect(stored.length).toBeGreaterThan(0);
      expect(stored.toString('utf8')).not.toContain(API_KEY);

      const decrypted = await cryptography.decrypt({
        ciphertext: stored,
        iv: Buffer.from(row?.initialization_vector ?? []),
        authTag: Buffer.from(row?.authentication_tag ?? []),
      });
      expect(JSON.parse(decrypted.toString('utf8'))).toEqual({ apiKey: API_KEY });

      expect(await schemaSnapshot()).toEqual(schemaBefore);
    });
  });
});

describe('Credentials API — vault unlock, lock, remember, and status routes', () => {
  const app = new Hono().route('/api/credentials', credentialsApi);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POST /vault/unlock forwards rememberOnDevice: undefined when omitted and returns status + rememberOnDevice', async () => {
    vi.mocked(container.unlockVaultUseCase.execute).mockResolvedValue(undefined);
    vi.mocked(container.getVaultStatusUseCase.execute).mockResolvedValue({
      isUnlocked: true,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'not_remembered' },
    });

    const res = await app.request('/api/credentials/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'secret-passphrase' }),
    });

    expect(res.status).toBe(200);
    expect(container.unlockVaultUseCase.execute).toHaveBeenCalledWith('secret-passphrase', {
      rememberOnDevice: undefined,
    });
    expect(await res.json()).toEqual({
      success: true,
      message: 'VAULT_UNLOCKED',
      status: {
        isUnlocked: true,
        configuredServices: [],
        enabledServices: [],
        rememberOnDevice: { kind: 'not_remembered' },
      },
      rememberOnDevice: { kind: 'not_remembered' },
    });
  });

  it('POST /vault/unlock forwards rememberOnDevice: true and returns remembered status', async () => {
    vi.mocked(container.unlockVaultUseCase.execute).mockResolvedValue(undefined);
    vi.mocked(container.getVaultStatusUseCase.execute).mockResolvedValue({
      isUnlocked: true,
      configuredServices: ['openai'],
      enabledServices: ['openai'],
      rememberOnDevice: { kind: 'remembered' },
    });

    const res = await app.request('/api/credentials/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'secret-passphrase', rememberOnDevice: true }),
    });

    expect(res.status).toBe(200);
    expect(container.unlockVaultUseCase.execute).toHaveBeenCalledWith('secret-passphrase', {
      rememberOnDevice: true,
    });
    expect(await res.json()).toEqual({
      success: true,
      message: 'VAULT_UNLOCKED',
      status: {
        isUnlocked: true,
        configuredServices: ['openai'],
        enabledServices: ['openai'],
        rememberOnDevice: { kind: 'remembered' },
      },
      rememberOnDevice: { kind: 'remembered' },
    });
  });

  it('POST /vault/unlock rejects an empty password with HTTP 400', async () => {
    const res = await app.request('/api/credentials/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '' }),
    });

    expect(res.status).toBe(400);
    expect(container.unlockVaultUseCase.execute).not.toHaveBeenCalled();
  });

  it('POST /vault/unlock returns HTTP 401 INVALID_PASSWORD on wrong passphrase', async () => {
    vi.mocked(container.unlockVaultUseCase.execute).mockRejectedValue(new Error('INVALID_PASSWORD'));

    const res = await app.request('/api/credentials/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password', rememberOnDevice: true }),
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: 'INVALID_PASSWORD' });
  });

  it('POST /vault/lock calls lockVaultUseCase and is idempotent (HTTP 200 VAULT_LOCKED)', async () => {
    vi.mocked(container.lockVaultUseCase.execute).mockResolvedValue({ kind: 'not_remembered' });

    const first = await app.request('/api/credentials/vault/lock', { method: 'POST' });
    const second = await app.request('/api/credentials/vault/lock', { method: 'POST' });

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      status: 'VAULT_LOCKED',
      rememberOnDevice: { kind: 'not_remembered' },
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({
      status: 'VAULT_LOCKED',
      rememberOnDevice: { kind: 'not_remembered' },
    });
    expect(container.lockVaultUseCase.execute).toHaveBeenCalledTimes(2);
  });

  it('PUT /vault/remember returns HTTP 200 with updated rememberOnDevice when unlocked', async () => {
    vi.mocked(container.setVaultRememberUseCase.execute).mockResolvedValue({ kind: 'remembered' });

    const res = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: true }),
    });

    expect(res.status).toBe(200);
    expect(container.setVaultRememberUseCase.execute).toHaveBeenCalledWith(true);
    expect(await res.json()).toEqual({ rememberOnDevice: { kind: 'remembered' } });
  });

  it('PUT /vault/remember returns HTTP 401 VAULT_LOCKED when vault is locked', async () => {
    vi.mocked(container.setVaultRememberUseCase.execute).mockRejectedValue(new Error('VAULT_LOCKED'));

    const res = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: true }),
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'VAULT_LOCKED' });
  });

  it('PUT /vault/remember returns HTTP 503 KEYRING_UNAVAILABLE when enabling without keyring', async () => {
    vi.mocked(container.setVaultRememberUseCase.execute).mockRejectedValue(
      new Error('KEYRING_UNAVAILABLE'),
    );

    const res = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: true }),
    });

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'KEYRING_UNAVAILABLE' });
  });

  it('PUT /vault/remember rejects invalid request bodies with HTTP 400', async () => {
    const res = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: 'yes' }),
    });

    expect(res.status).toBe(400);
    expect(container.setVaultRememberUseCase.execute).not.toHaveBeenCalled();
  });

  it('GET /vault/status returns rememberOnDevice both when locked and when unlocked', async () => {
    vi.mocked(container.getVaultStatusUseCase.execute).mockResolvedValueOnce({
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'not_remembered' },
    });

    const lockedRes = await app.request('/api/credentials/vault/status');
    expect(lockedRes.status).toBe(200);
    expect(await lockedRes.json()).toEqual({
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'not_remembered' },
    });

    vi.mocked(container.getVaultStatusUseCase.execute).mockResolvedValueOnce({
      isUnlocked: true,
      configuredServices: ['kraken'],
      enabledServices: ['kraken'],
      rememberOnDevice: { kind: 'remembered' },
    });

    const unlockedRes = await app.request('/api/credentials/vault/status');
    expect(unlockedRes.status).toBe(200);
    expect(await unlockedRes.json()).toEqual({
      isUnlocked: true,
      configuredServices: ['kraken'],
      enabledServices: ['kraken'],
      rememberOnDevice: { kind: 'remembered' },
    });
  });
});

describe('Credentials API — DIContainer keyring wiring & MOCK_MODE isolation', () => {
  const ENV_KEYS = ['LEDGER_DB_PATH', 'VAULT_DB_PATH', 'ADVISOR_DB_PATH', 'DUCKDB_PATH', 'MOCK_MODE'] as const;
  let dir: string;
  const saved = new Map<string, string | undefined>();

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'credentials-vault-'));
    for (const key of ENV_KEYS) saved.set(key, process.env[key]);
    process.env.LEDGER_DB_PATH = path.join(dir, 'ledger.db');
    process.env.VAULT_DB_PATH = path.join(dir, 'vault.db');
    process.env.ADVISOR_DB_PATH = path.join(dir, 'ai-advisor.db');
    process.env.DUCKDB_PATH = ':memory:';
    delete process.env.MOCK_MODE;
    closeLedgerDb();
  });

  afterEach(() => {
    closeLedgerDb();
    for (const key of ENV_KEYS) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('wires unlock, remember toggle, status, and idempotent lock end-to-end with an injected fake keyring', async () => {
    const { DIContainer } = await vi.importActual<typeof import('../../di/container.js')>(
      '../../di/container.js',
    );
    const fakeKeyring = new InMemoryVaultKeyringPort();
    const realContainer = new DIContainer({ vaultKeyringPort: fakeKeyring });
    await realContainer.sqlitePort.initialize();
    const app = new Hono().route('/api/credentials', createCredentialsApi(realContainer));

    // Locked status includes rememberOnDevice
    const initialStatus = await app.request('/api/credentials/vault/status');
    expect(initialStatus.status).toBe(200);
    expect(await initialStatus.json()).toEqual({
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'not_remembered' },
    });

    // Cannot toggle remember while locked
    const lockedToggle = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: true }),
    });
    expect(lockedToggle.status).toBe(401);
    expect(await lockedToggle.json()).toEqual({ error: 'VAULT_LOCKED' });

    // Unlock with rememberOnDevice: true persists 32B key in fake keyring
    const unlockRes = await app.request('/api/credentials/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'strong-passphrase', rememberOnDevice: true }),
    });
    expect(unlockRes.status).toBe(200);
    expect(fakeKeyring.storedKey).not.toBeNull();
    expect(fakeKeyring.storedKey?.length).toBe(32);
    expect(await unlockRes.json()).toMatchObject({
      success: true,
      message: 'VAULT_UNLOCKED',
      rememberOnDevice: { kind: 'remembered' },
    });

    // Disable remember while unlocked deletes keyring entry but keeps vault unlocked
    const disableRes = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: false }),
    });
    expect(disableRes.status).toBe(200);
    expect(await disableRes.json()).toEqual({ rememberOnDevice: { kind: 'not_remembered' } });
    expect(fakeKeyring.storedKey).toBeNull();
    expect(realContainer.cryptographyPort.isUnlocked()).toBe(true);

    // Re-enable remember while unlocked re-saves derived key
    const enableRes = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: true }),
    });
    expect(enableRes.status).toBe(200);
    expect(await enableRes.json()).toEqual({ rememberOnDevice: { kind: 'remembered' } });
    expect(fakeKeyring.storedKey?.length).toBe(32);

    // Explicit lock clears RAM and deletes keyring entry (idempotent)
    const lockRes = await app.request('/api/credentials/vault/lock', { method: 'POST' });
    expect(lockRes.status).toBe(200);
    expect(await lockRes.json()).toEqual({
      status: 'VAULT_LOCKED',
      rememberOnDevice: { kind: 'not_remembered' },
    });
    expect(realContainer.cryptographyPort.isUnlocked()).toBe(false);
    expect(fakeKeyring.storedKey).toBeNull();

    const lockAgain = await app.request('/api/credentials/vault/lock', { method: 'POST' });
    expect(lockAgain.status).toBe(200);
    expect(await lockAgain.json()).toEqual({
      status: 'VAULT_LOCKED',
      rememberOnDevice: { kind: 'not_remembered' },
    });
  });

  it('binds DisabledVaultKeyringAdapter when MOCK_MODE=true and never touches host OS Keychain', async () => {
    process.env.MOCK_MODE = 'true';
    const { DIContainer } = await vi.importActual<typeof import('../../di/container.js')>(
      '../../di/container.js',
    );
    const mockContainer = new DIContainer();
    expect(mockContainer.vaultKeyringPort).toBeInstanceOf(DisabledVaultKeyringAdapter);

    await mockContainer.sqlitePort.initialize();
    const restoreResult = await mockContainer.restoreVaultFromKeyringUseCase.execute();
    expect(restoreResult).toEqual({ restored: false });

    const app = new Hono().route('/api/credentials', createCredentialsApi(mockContainer));

    const statusRes = await app.request('/api/credentials/vault/status');
    expect(statusRes.status).toBe(200);
    expect(await statusRes.json()).toEqual({
      isUnlocked: false,
      configuredServices: [],
      enabledServices: [],
      rememberOnDevice: { kind: 'unavailable', reason: 'keyring_unavailable' },
    });

    // Unlock still succeeds even with rememberOnDevice: true when keyring is disabled/unavailable
    const unlockRes = await app.request('/api/credentials/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'mock-password', rememberOnDevice: true }),
    });
    expect(unlockRes.status).toBe(200);
    expect(await unlockRes.json()).toMatchObject({
      success: true,
      message: 'VAULT_UNLOCKED',
      rememberOnDevice: { kind: 'unavailable', reason: 'keyring_unavailable' },
    });

    // Enabling remember while unlocked returns 503 KEYRING_UNAVAILABLE
    const rememberRes = await app.request('/api/credentials/vault/remember', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remember: true }),
    });
    expect(rememberRes.status).toBe(503);
    expect(await rememberRes.json()).toEqual({ error: 'KEYRING_UNAVAILABLE' });
  });
});
