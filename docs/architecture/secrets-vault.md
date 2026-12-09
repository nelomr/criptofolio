# Local Secrets Management System (Vault)

> [!IMPORTANT]
> **Privacy First Architecture**: This module ensures that highly sensitive API keys (e.g., Kraken API, OpenAI, Anthropic) are never stored in plaintext and never leave the local machine.

## High-Level Overview

The Local Secrets Management System (Vault) provides a secure enclave for Criptofolio to store and retrieve third-party credentials. Because Criptofolio runs locally on the user's machine or in isolated containers, it does not depend on external cloud KMS services.

To mitigate the risk of physical database exfiltration or memory inspection, the vault uses **AES-256-GCM** authenticated encryption with a password-derived 32-byte master key (`scrypt` + persisted `kdf_salt`) and an opt-in operating system keyring integration (`@napi-rs/keyring`) to remember the derived key across restarts when explicitly enabled by the user. All components follow **Hexagonal Architecture (Ports & Adapters)** so cryptographic primitives, SQLite storage, and OS keyring I/O remain decoupled from application logic.

## Architecture & Data Flow

### Hexagonal Design

The Vault module is split into three layers:

- **Domain Layer**:
  - `IVaultCredentialsPort`: Persistence contract for encrypted service credentials and `vault_metadata` (`kdf_salt`, `verification_payload`).
  - `ICryptographyPort` & `IMasterKeyExporterPort`: Encryption/decryption lifecycle, password/buffer initialization, RAM lock/zeroing, and defensive 32-byte key export (`copyMasterKey(): Buffer | null`).
  - `IVaultKeyringPort`: OS keyring boundary (`getRememberedKey`, `saveRememberedKey`, `deleteRememberedKey`, `getStatus`) with closed discriminated-union statuses (`found` | `not_found` | `unavailable`).
- **Application Layer**:
  - `UnlockVaultUseCase`: Derives and verifies the master key against `verification_payload` (`vaultVerifier.ts`), and optionally persists a copy of the 32-byte derived key to `IVaultKeyringPort` when `rememberOnDevice === true`.
  - `RestoreVaultFromKeyringUseCase`: Non-fatal startup restore that reads any remembered 32-byte key from `IVaultKeyringPort`, verifies it against `vault_metadata.verification_payload`, and fails closed (locking RAM and deleting stale/orphaned keyring entries) if verification fails or metadata is missing.
  - `SetVaultRememberUseCase`: Enables or revokes OS keyring persistence while the vault is unlocked without re-deriving `kdf_salt` or re-encrypting stored ciphertexts.
  - `LockVaultUseCase`: Scrubs in-memory key material (`lock()`) and deletes any remembered keyring entry (`deleteRememberedKey()`).
  - `StoreServiceCredentialUseCase`, `GetVaultStatusUseCase`, `ToggleVaultProviderUseCase`.
- **Infrastructure Layer**:
  - `SqliteVaultAdapter`: Stores ciphertexts, IVs, GCM authentication tags, and `vault_metadata`.
  - `AesGcmCryptographyAdapter`: Performs AES-256-GCM encryption/decryption, defensively copies incoming `Buffer` keys via `Buffer.from()`, and zeroes prior key buffers (`masterKey.fill(0)`) before replacement or lock.
  - `OsVaultKeyringAdapter`: Dynamically loads `@napi-rs/keyring` (`service: 'criptofolio'`, `account: 'vault_derived_key'`), encodes/decodes base64 32-byte keys, caches probed availability in memory to avoid per-request Keychain IPC prompts, and degrades cleanly to `unavailable` on headless/locked systems with **zero** fallback to random keys or environment variables.
  - `DisabledVaultKeyringAdapter`: Bound automatically when `MOCK_MODE=true` so mock/test runs never touch the host OS keyring.

```mermaid
sequenceDiagram
    participant Boot as Boot / Settings UI
    participant BFF as Hono BFF
    participant UC as Vault Use Cases
    participant Crypto as AesGcmCryptographyAdapter
    participant DB as SqliteVaultAdapter
    participant KR as OsVaultKeyringAdapter

    Note over Boot,KR: Non-Fatal Boot Restore (after sqlitePort.initialize, before serve)
    Boot->>UC: RestoreVaultFromKeyringUseCase.execute()
    UC->>KR: getRememberedKey()
    alt found (32-byte derived key)
        UC->>DB: getMetadata('verification_payload')
        alt missing verifier or GCM decrypt mismatch
            UC->>Crypto: lock()
            UC->>KR: deleteRememberedKey()
        else verified ('criptofolio_vault_ok')
            UC->>Crypto: initialize(keyCopy)
        end
    end

    Note over Boot,KR: Interactive Unlock / Remember Toggle / Explicit Lock
    Boot->>BFF: POST /vault/unlock | PUT /vault/remember | POST /vault/lock
    BFF->>UC: execute(...)
    UC->>Crypto: initialize(...) / copyMasterKey() / lock()
    UC->>KR: saveRememberedKey(keyCopy) or deleteRememberedKey()
```

## Security Posture & Trade-Offs

1. **Authentication Tags (AES-256-GCM)**: Every encrypted value and `verification_payload` carries a 16-byte GCM authentication tag. Tampered ciphertexts or mismatched keys fail authentication immediately.
2. **Buffer Hygiene & Memory Scrubbing**: `AesGcmCryptographyAdapter.initialize(Buffer)` makes a defensive `Buffer.from()` copy and zeroes any previous `masterKey` buffer before overwriting. Callers zero temporary exported/decoded key buffers and decrypted verifier payloads (`buffer.fill(0)`) inside `finally` blocks.
3. **Fail-Closed Boot Restore & Zero Fallback**: Remember-on-device defaults to **off**. If the OS keyring is missing (headless Linux, Docker, locked Keychain), the adapter reports `{ kind: 'unavailable', reason: 'keyring_unavailable' }` with no random key or `CRIPTOFOLIO_MASTER_KEY` fallback. If a remembered key exists in the OS keyring after the SQLite database was wiped or re-keyed, boot restore refuses to create a new verifier, deletes `vault_derived_key`, and leaves the vault locked.
4. **Opt-In OS Keyring Security Trade-Off**:
   - **What stays protected**: The `criptofolio.db` SQLite file on disk remains encrypted with AES-256-GCM and cannot be decrypted from the database file alone (e.g., backup leaks or disk copy exfiltration).
   - **What changes when opted in**: Storing `vault_derived_key` in the OS keyring (macOS Keychain, Windows Credential Manager, Linux Secret Service) means any local process running under the **same OS user account** with permission to read that user's keyring could retrieve the derived key and decrypt the vault without knowing the master password. Users can revoke keyring persistence at any time via the Settings Switch or the **Lock Vault** action.
   - **Password rotation invariant**: Any future master-password change flow MUST overwrite or delete `criptofolio` / `vault_derived_key` in `IVaultKeyringPort`.
5. **Pino Log Redaction**: Sensitive credential payloads (`apiKey`, `authorization`) remain redacted from structured logs.

## API Contracts

 Shared Zod schemas live in `@criptofolio/shared-types` (`VaultRememberStatusSchema`, `VaultStatusSchema`, `UnlockVaultRequestSchema`, `SetVaultRememberRequestSchema`).

### `GET /api/credentials/vault/providers`

Lists all integration providers registered in the dynamic vault registry.

### `GET /api/credentials/vault/status`

Returns whether the vault is unlocked, configured/enabled provider IDs, and the closed `rememberOnDevice` union (`remembered` | `not_remembered` | `unavailable`).

- **Response** (`200 OK`):
  ```json
  {
    "isUnlocked": true,
    "configuredServices": ["kraken", "openai"],
    "enabledServices": ["kraken", "openai"],
    "rememberOnDevice": {
      "kind": "remembered"
    }
  }
  ```
  When unavailable:
  ```json
  {
    "isUnlocked": false,
    "configuredServices": [],
    "enabledServices": [],
    "rememberOnDevice": {
      "kind": "unavailable",
      "reason": "keyring_unavailable"
    }
  }
  ```
  *(In static frontend demo mode, `DemoVaultAdapter` returns `{ "kind": "unavailable", "reason": "demo_mode" }`.)*

### `POST /api/credentials/vault/unlock`

Unlocks the vault with the master password and optionally saves the derived key in the OS keyring (`rememberOnDevice` defaults to `false`). If `rememberOnDevice: true` is requested while the OS keyring is unavailable, the vault still unlocks in RAM for the current session without failing the unlock request.

- **Request Body**:
  ```json
  {
    "password": "user-master-password",
    "rememberOnDevice": true
  }
  ```

### `POST /api/credentials/vault/lock`

Idempotently locks the vault in RAM (zeroing the in-memory master key) and deletes any remembered `vault_derived_key` from the OS keyring.

- **Response** (`200 OK`):
  ```json
  {
    "status": "VAULT_LOCKED",
    "rememberOnDevice": {
      "kind": "not_remembered"
    }
  }
  ```

### `PUT /api/credentials/vault/remember`

Toggles OS keyring persistence while the vault is already unlocked.

- **Request Body**:
  ```json
  {
    "remember": true
  }
  ```
- **Responses**:
  - `200 OK`: `{ "rememberOnDevice": { "kind": "remembered" } }` (or `"not_remembered"` when `remember: false`)
  - `401 Unauthorized`: `{ "error": "VAULT_LOCKED" }` when called while the vault is locked
  - `503 Service Unavailable`: `{ "error": "KEYRING_UNAVAILABLE" }` when `remember: true` and no accessible OS keyring is available

### `POST /api/credentials/vault/:service`

Encrypts and stores a credential payload for a registered provider. Returns `401 VAULT_LOCKED` if the vault is locked.

### `PATCH /api/credentials/vault/:service/status`

Enables or disables a configured provider without deleting its encrypted credentials.

## Isolation in Mock, Test, and Static Demo Modes

- **`MOCK_MODE=true`**: Uses in-memory libSQL (`:memory:`) AND binds `DisabledVaultKeyringAdapter` so local mock development never reads, overwrites, or deletes a developer's real OS Keychain entry (`rememberOnDevice` reports `{ kind: 'unavailable', reason: 'keyring_unavailable' }`).
- **`NODE_ENV=test`**: `apps/backend/src/index.ts` skips automatic boot keyring restore, and unit/route tests inject fake `IVaultKeyringPort` instances.
- **Static Demo (`VITE_DEMO_MODE=true`)**: `DemoSessionState` and `DemoVaultAdapter` simulate unlock/lock purely in browser memory and report `{ kind: 'unavailable', reason: 'demo_mode' }` (disabling the Remember-on-device Switch in Settings with a localized explanation).
