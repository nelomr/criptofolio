---
"@criptofolio/shared-types": minor
"@criptofolio/backend": minor
"@criptofolio/frontend": minor
---

- Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
- Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.
