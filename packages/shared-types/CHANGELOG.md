# @criptofolio/shared-types

## 0.2.0

### Minor Changes

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.

## 0.1.0

Initial public release.
