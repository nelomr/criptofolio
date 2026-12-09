# local-secrets-vault Specification

## Purpose
TBD - created by archiving change local-secrets-vault. Update Purpose after archive.
## Requirements
### Requirement: Encrypt and store API keys
The system SHALL securely encrypt and store API keys in the local SQLite database using a cryptographically random, per-installation salt for KDF derivation.

#### Scenario: Successful key storage
- **WHEN** user submits an API key through the vault interface
- **THEN** the system encrypts the key with AES-256-GCM and stores the ciphertext, initialization vector, and authentication tag in `criptofolio.db`

#### Scenario: Salt generation on first use
- **WHEN** the vault is initialized for the first time on a new installation
- **THEN** a random 16-byte salt SHALL be generated via `crypto.randomBytes(16)` and persisted in the `vault_metadata` table

#### Scenario: Salt retrieval on subsequent use
- **WHEN** the vault is initialized on a system that already has a persisted salt
- **THEN** the adapter SHALL read the salt from `vault_metadata` and use it for `scrypt` key derivation

### Requirement: Graceful fallback for Master Key derivation
(Previously: Native OS keychain lookup with fallback to password prompt or environment variable.)

The vault MUST stay locked until password-unlocked unless opted in to remember the derived key in the OS keyring (`@napi-rs/keyring`, service `'criptofolio'`, account `'vault_derived_key'`, base64 32-byte key). It MUST NOT touch `'master_key'`, alter `kdf_salt` or ciphertexts, or fall back to random or `CRIPTOFOLIO_MASTER_KEY` keys.

#### Scenario: Native Desktop with remembered key
- **GIVEN** a keyring holding a valid `vault_derived_key`
- **WHEN** the backend boots
- **THEN** the key verifies against `vault_metadata.verification_payload` and unlocks the vault

#### Scenario: Native Desktop without opt-in
- **GIVEN** a keyring without `vault_derived_key`
- **WHEN** the backend boots
- **THEN** the vault stays locked until password-unlocked

#### Scenario: Headless or Docker without OS keyring
- **GIVEN** no accessible OS keyring
- **WHEN** boot or remember-on-device runs
- **THEN** no fallback activates, the vault stays locked, and `rememberOnDevice` is `{ kind: 'unavailable', reason: 'keyring_unavailable' }`

### Requirement: Secure memory scrubbing
The system SHALL clear ALL plaintext buffers from memory immediately after encryption, decryption, or network transmission. Both the encrypt and decrypt paths MUST scrub their respective buffers.

#### Scenario: Memory cleanup after encryption
- **WHEN** an encryption operation concludes
- **THEN** the plaintext `Buffer` containing the API key is zeroed out using `buffer.fill(0)` inside the cryptography adapter

#### Scenario: Memory cleanup after decryption
- **WHEN** a decryption operation returns a plaintext buffer to a Use Case consumer
- **THEN** the consumer SHALL call `decryptedBuffer.fill(0)` after converting the buffer to its target type (e.g., string for JSON parsing)

### Requirement: Log redaction
The system SHALL NOT leak plaintext credentials in the application logs.

#### Scenario: Automatic redaction
- **WHEN** a request containing an `apiKey` or `authorization` header is logged
- **THEN** the value is censored with `[CONFIDENTIAL_CRIPTOFOLIO]` in the standard output

### Requirement: Strict Hexagonal Isolation
The local secrets vault SHALL adhere to strict Hexagonal Architecture. The HTTP delivery layer (router) MUST NOT import or instantiate infrastructure adapters or execute database queries directly. All requests MUST be routed through Application Use Cases.

#### Scenario: Architecture Boundary Enforcement
- **WHEN** a request is made to the credentials API
- **THEN** the router delegates execution to a Use Case (e.g., `UnlockVaultUseCase`), which in turn interfaces with Domain Ports (`ICredentialsRepository`, `ICryptographyPort`), avoiding any direct coupling to SQLite or `node:crypto`.

### Requirement: Deterministic Database Bootstrap
The database connection MUST NOT use an Immediately Invoked Function Expression (IIFE) at the module level. Initialization and table creation MUST be an explicit asynchronous process that halts server startup upon failure.

#### Scenario: Failing Initialization
- **WHEN** the `initializeDatabase()` method encounters a fatal SQL error
- **THEN** the application throws an exception and halts, preventing the server from accepting requests in a corrupted state.

### Requirement: Development Mock Isolation
(Previously: Database mock mode isolated libSQL to `:memory:`.)

Database and keyring infrastructures MUST isolate `MOCK_MODE=true` from persistent host state.

#### Scenario: Mock Mode Execution
- **GIVEN** `MOCK_MODE=true`
- **WHEN** the backend initializes
- **THEN** libSQL uses `:memory:` leaving no filesystem artifact

#### Scenario: Mock Mode Keyring Isolation
- **GIVEN** `MOCK_MODE=true`
- **WHEN** any vault operation runs
- **THEN** the host OS keyring MUST NOT be accessed and `rememberOnDevice` SHALL be `{ kind: 'unavailable', reason: 'keyring_unavailable' }`

### Requirement: Database Abstraction
The system SHALL abstract database interactions for system credentials behind an `ICredentialsRepository` port. The repository MUST support storing and retrieving JSON-serialized objects as encrypted buffers, in addition to simple strings.

#### Scenario: Fetching Configured Services
- **WHEN** the `GetVaultStatusUseCase` needs to verify which services are configured
- **THEN** it calls `ICredentialsRepository.getConfiguredServices()` instead of executing a raw SQL query.

#### Scenario: Saving Complex Credentials
- **WHEN** the `StoreServiceCredentialUseCase` receives a payload object containing multiple keys (e.g., `{ apiKey: "...", apiSecret: "..." }`)
- **THEN** the payload is serialized to a JSON string, converted to a Buffer, encrypted via `ICryptographyPort`, and passed to the repository for storage.

### Requirement: Cryptography Abstraction
The system SHALL abstract cryptographic operations behind an `ICryptographyPort`. The API layer MUST NOT contain hardcoded algorithms, salts, or direct `node:crypto` imports.

#### Scenario: Deriving the Master Key
- **WHEN** the vault is unlocked
- **THEN** the `UnlockVaultUseCase` delegates the key derivation and initialization to the `ICryptographyPort`, passing only the raw password.

### Requirement: Open/Closed API Status Response
(Previously: Vault status returned dynamic configured services instead of hardcoded booleans.)

`GET /api/credentials/vault/status` SHALL return dynamic service lists plus `rememberOnDevice` (`VaultRememberStatus`: `{ kind: 'remembered' } | { kind: 'not_remembered' } | { kind: 'unavailable'; reason: 'keyring_unavailable' | 'demo_mode' }`).

#### Scenario: Checking Vault Status
- **GIVEN** a locked or unlocked vault
- **WHEN** `GET /api/credentials/vault/status` is requested
- **THEN** the response includes `isUnlocked`, `configuredServices`, `enabledServices`, and `rememberOnDevice`

#### Scenario: Static Demo Mode Status
- **GIVEN** static demo mode is active
- **WHEN** vault status is requested
- **THEN** `rememberOnDevice` SHALL be `{ kind: 'unavailable', reason: 'demo_mode' }`

### Requirement: Strict type safety in Application layer
All Use Case return types SHALL be explicitly typed. The `any` type SHALL NOT appear in any production code within the `core/application/` layer.

#### Scenario: GetServiceCredentialUseCase return type
- **WHEN** `GetServiceCredentialUseCase.execute()` is inspected
- **THEN** its return type SHALL be `Promise<Record<string, string> | null>`, NOT `Promise<any>`

#### Scenario: Use Case port encapsulation
- **WHEN** a Use Case class is inspected
- **THEN** injected ports SHALL be `private readonly`, not `public readonly`

### Requirement: Port naming convention
All domain port interfaces SHALL follow the project's Port/Adapter nomenclature. Interface names MUST use the "Port" suffix (e.g., `IVaultCredentialsPort`), NOT "Repository".

#### Scenario: Credentials port naming
- **WHEN** the vault credentials port interface is inspected
- **THEN** it SHALL be named `IVaultCredentialsPort` in `domain/ports/IVaultCredentialsPort.ts`, NOT `ICredentialsRepository`

#### Scenario: Adapter naming consistency
- **WHEN** an infrastructure adapter implementing a port is inspected
- **THEN** it SHALL use the "Adapter" suffix (e.g., `SqliteVaultRepositoryAdapter`)

### Requirement: Service parameter validation
The `POST /vault/:service` endpoint SHALL validate the `:service` URL parameter against the known provider registry before processing the request.

#### Scenario: Valid service identifier
- **WHEN** a POST request is made to `/vault/KRAKEN_API` and `KRAKEN_API` is a registered provider
- **THEN** the request is processed normally

#### Scenario: Invalid service identifier
- **WHEN** a POST request is made to `/vault/UNKNOWN_SERVICE` and `UNKNOWN_SERVICE` is not a registered provider
- **THEN** the endpoint SHALL return HTTP 400 with `{ success: false, error: "Unknown provider" }`

### Requirement: Structured logging throughout
The API Gateway entry point SHALL use the structured `bffLogger` (Pino) for all log output instead of raw `console.*` methods, to ensure redaction rules apply globally.

#### Scenario: Bootstrap logging
- **WHEN** the server starts successfully or fails to start
- **THEN** log messages SHALL be emitted via `bffLogger.info()` or `bffLogger.fatal()`, NOT via `console.log/error`

#### Scenario: Proxy error logging
- **WHEN** a proxy request fails
- **THEN** the error SHALL be logged via `bffLogger.error()` with the error object attached

### Requirement: Full i18n coverage in vault UI
All user-visible strings in the vault settings UI SHALL use `t()` translation calls. No hardcoded strings SHALL appear in the template.

#### Scenario: Status badges
- **WHEN** a provider card renders its configuration status badge
- **THEN** it SHALL use `t('vault.provider.status.configured')` and `t('vault.provider.status.not_configured')` instead of hardcoded English strings

#### Scenario: Action buttons
- **WHEN** the save button renders its label
- **THEN** it SHALL use `t('vault.actions.save')` instead of the hardcoded string "Save"

### Requirement: No `any` type in frontend production code
All TypeScript files in the frontend SHALL use `unknown` instead of `any` for error handling and untyped data, with explicit type narrowing.

#### Scenario: Error handling in composables
- **WHEN** a catch block captures an error
- **THEN** the variable SHALL be typed as `unknown` and narrowed via `error instanceof Error` before accessing `.message`

#### Scenario: BFF error parsing
- **WHEN** `parseBffError` receives error response data
- **THEN** its parameter SHALL be typed as `unknown` and narrowed with `typeof` guards

### Requirement: Test lifecycle correctness
All test suites SHALL properly register lifecycle hooks. Imported lifecycle functions SHALL be called, not left as dangling expressions.

#### Scenario: afterEach cleanup
- **WHEN** `afterEach` is imported in a test file
- **THEN** it SHALL be invoked as `afterEach(() => { ... })`, not declared as a standalone arrow function

### Requirement: Opt-in Device Keyring Persistence and Explicit Lock
Keyring I/O SHALL sit behind `IVaultKeyringPort` (`OsVaultKeyringAdapter`). Remember-on-device MUST default to off. Copied key buffers MUST be zeroed after use, and `initialize(Buffer)` MUST defensively copy its input. Any future password-change flow MUST delete or overwrite `vault_derived_key`.

#### Scenario: Opt-in on password unlock
- **GIVEN** a locked vault and available keyring
- **WHEN** `POST /api/credentials/vault/unlock` succeeds with `rememberOnDevice: true`
- **THEN** the base64 32-byte derived key is saved under `criptofolio`/`vault_derived_key`

#### Scenario: Toggle remember while unlocked
- **GIVEN** an unlocked vault and available keyring
- **WHEN** `PUT /api/credentials/vault/remember` sets `rememberOnDevice`
- **THEN** the key copy is saved (then scrubbed) or deleted while keeping the vault unlocked

#### Scenario: Reject remember toggle when locked or unavailable
- **GIVEN** a locked vault or unavailable keyring
- **WHEN** `PUT /api/credentials/vault/remember` is called
- **THEN** it fails with `VAULT_LOCKED` or keyring-unavailable without fallback

#### Scenario: Explicit vault lock
- **GIVEN** an unlocked or locked vault
- **WHEN** `POST /api/credentials/vault/lock` is called
- **THEN** RAM key material is scrubbed and `vault_derived_key` is deleted

### Requirement: Vault Remember-on-Device UI Controls and Disclosure
The UI SHALL expose an opt-in Switch (default off) in `VaultLockedState.vue` and `VaultSettings.vue`, localized trade-off copy, and an explicit Lock Vault button while unlocked.

#### Scenario: Unlocked controls and trade-off disclosure
- **GIVEN** an unlocked vault and available keyring
- **WHEN** `VaultSettings.vue` renders
- **THEN** it displays the remember Switch, localized copy stating the DB alone stays useless while same-user processes reading the keyring could decrypt the vault, and a Lock Vault button

#### Scenario: Unavailable keyring or demo mode in UI
- **GIVEN** `rememberOnDevice.kind === 'unavailable'`
- **WHEN** `VaultLockedState.vue` or `VaultSettings.vue` renders
- **THEN** the Switch SHALL be disabled with a localized reason message
