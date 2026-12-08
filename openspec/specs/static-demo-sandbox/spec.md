# Static Demo Sandbox Specification

## Purpose

Defines the zero-backend demo sandbox (`VITE_DEMO_MODE=true`) for exploring Portfolio, Tax, Settings, Vault, and AI Advisor in-browser.

## Requirements

### Requirement: Zero-Backend Execution
When `VITE_DEMO_MODE=true`, queries, mutations, and streams MUST resolve via in-memory demo adapters with zero backend or external HTTP/SSE/WebSocket calls. When `VITE_DEMO_MODE` is not `'true'`, demo code MUST NOT bundle or execute.

#### Scenario: Workspace navigation without network requests
- **GIVEN** the app runs with `VITE_DEMO_MODE=true`
- **WHEN** a visitor visits Portfolio, Tax, Settings, Vault, and AI Advisor
- **THEN** all views render synthetic data with zero backend or external network requests

#### Scenario: Production bundle isolation
- **GIVEN** the app builds with `VITE_DEMO_MODE` unset or not `'true'`
- **WHEN** the production bundle is generated
- **THEN** zero demo modules or synthetic fixtures are bundled

### Requirement: Synthetic Multi-Currency Fixtures
The sandbox MUST provide secret-scanner-safe synthetic fixtures (`Portfolio`, `Fiscal`, `CryptoMetrics`, `Advisor`, `Vault`, `MarketData`, `Wallet`, `Settings`) with pre-computed `EUR`/`USD` snapshots, MUST NOT run frontend FX arithmetic, and MUST NOT use `defineStore`.

#### Scenario: Currency toggle uses pre-computed snapshots
- **GIVEN** demo mode displays `EUR` portfolio and fiscal metrics
- **WHEN** the visitor switches base currency to `USD`
- **THEN** views update to pre-computed `USD` values without frontend FX conversion arithmetic

#### Scenario: Locale toggle maintains dictionary parity
- **GIVEN** demo mode runs in the default locale
- **WHEN** the visitor toggles between `EN` and `ES`
- **THEN** all UI text, demo badges, reset controls, and notices render in the selected locale

### Requirement: Session Mutations and Demo Reset
The sandbox MUST support in-session transaction edits/overrides, fiscal CSV export, demo Vault unlock/lock, and reset to baseline fixtures. Mutations MUST remain ephemeral across page reloads.

#### Scenario: Transaction edits and CSV export
- **GIVEN** demo mode is active on the Tax ledger
- **WHEN** the visitor edits a transaction and exports CSV
- **THEN** the updated record appears in-session and in the exported CSV

#### Scenario: Demo Vault unlock and lock
- **GIVEN** the demo Vault is locked
- **WHEN** the visitor unlocks it via the demo flow
- **THEN** synthetic credentials become accessible in-session until locked or reset

#### Scenario: Resetting demo state
- **GIVEN** the visitor modified transactions, currency, or Vault state
- **WHEN** the visitor triggers "Reset Demo"
- **THEN** demo state reverts to baseline fixtures and active queries refresh

#### Scenario: Ephemeral state on reload
- **GIVEN** the visitor mutated demo state
- **WHEN** the page reloads
- **THEN** the sandbox reinitializes from baseline fixtures

### Requirement: Scripted AI Advisor and Market Ticks
The sandbox MUST stream scripted AI Advisor responses with simulated tool-call events and MUST emit periodic synthetic price ticks via `IMarketDataPort` with timer cleanup on last unsubscribe.

#### Scenario: Scripted AI Advisor streaming
- **GIVEN** the visitor opens AI Advisor in demo mode
- **WHEN** the visitor sends a prompt
- **THEN** simulated tool-call events and text chunks stream until completion without external calls

#### Scenario: Simulated price ticks and cleanup
- **GIVEN** a view subscribes to market prices in demo mode
- **WHEN** tick intervals elapse
- **THEN** synthetic prices update for subscribers and unsubscribing the last consumer stops the timer

### Requirement: External Action Notices
Actions requiring live external services (Web3/exchange sync, API key checks) MUST NOT throw unhandled network errors; they SHALL suppress external calls and display a localized demo notice.

#### Scenario: External sync in demo mode
- **GIVEN** demo mode is active
- **WHEN** the visitor triggers Web3 or exchange sync
- **THEN** no external call runs and a localized demo notice displays while preserving session data

#### Scenario: Live API key verification in demo mode
- **GIVEN** demo mode is active in Settings, Vault, or Advisor configuration
- **WHEN** the visitor triggers external API key verification
- **THEN** no external request runs and a localized demo notice explains live checks are disabled
