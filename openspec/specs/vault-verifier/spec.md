# Vault Verifier Specification

## Purpose

Password verification for the vault.

## Requirements

### Requirement: Password Verification
The system SHALL verify the master password during the `/vault/unlock` operation by decrypting a known verification payload.

#### Scenario: Successful unlock with correct password
- **WHEN** the user provides the correct password for an existing vault
- **THEN** the system successfully decrypts the verification payload and unlocks the vault

#### Scenario: Failed unlock with incorrect password
- **WHEN** the user provides an incorrect password for an existing vault
- **THEN** the system fails to decrypt the verification payload
- **THEN** the system throws an "INVALID_PASSWORD" error immediately

#### Scenario: First-time vault initialization
- **WHEN** the vault is unlocked for the first time (no salt exists)
- **THEN** the system generates a new salt and derives the key
- **THEN** the system encrypts a known verification payload and stores it in the database

#### Scenario: Missing verification payload on existing vault
- **WHEN** an older vault is unlocked that has a salt but no verification payload
- **THEN** the system assumes the provided key is valid and retroactively encrypts and stores a new verification payload using the provided key
### Requirement: Boot-Time Keyring Restore Verification
At backend boot after database initialization, if a remembered derived key exists in the OS keyring (`criptofolio`/`vault_derived_key`), the system SHALL verify it against `vault_metadata.verification_payload` before unlocking the vault. Boot-time restore MUST NOT retroactively create a missing `verification_payload`, MUST scrub all temporary decoded key and plaintext verifier buffers after use, and MUST NOT run when `MOCK_MODE=true` or in test runs.

#### Scenario: Successful boot-time restore
- **GIVEN** a valid base64-encoded 32-byte remembered key in the OS keyring and a matching `vault_metadata.verification_payload` in SQLite
- **WHEN** the backend boots
- **THEN** the system verifies the payload, unlocks the vault in memory with a defensive copy of the key, scrubs temporary buffers, and retains the keyring entry

#### Scenario: Failed verification with stale or mismatched keyring key
- **GIVEN** a remembered key in the OS keyring that fails to decrypt `vault_metadata.verification_payload`
- **WHEN** the backend boots
- **THEN** the system deletes the keyring entry, scrubs temporary buffers, keeps the vault locked, and completes startup without crashing

#### Scenario: Orphaned keyring entry when verification payload is missing
- **GIVEN** a remembered key in the OS keyring and no `verification_payload` row in `vault_metadata` (such as after a database wipe)
- **WHEN** the backend boots
- **THEN** the system MUST NOT create a verification payload, deletes the orphaned keyring entry, keeps the vault locked, and completes startup

#### Scenario: Malformed keyring entry
- **GIVEN** a stored keyring entry that does not decode to exactly 32 bytes
- **WHEN** the backend boots
- **THEN** the system deletes the malformed keyring entry, keeps the vault locked, and completes startup

#### Scenario: Missing entry or unavailable keyring at boot
- **GIVEN** no remembered key entry exists or the OS keyring is unavailable
- **WHEN** the backend boots
- **THEN** the vault remains locked and server startup completes normally
