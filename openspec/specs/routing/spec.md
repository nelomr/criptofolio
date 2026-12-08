# Routing Specification

## Purpose

Application routing.

## Requirements

### Requirement: Application Routing Management
The system SHALL use Vue Router to manage application views and navigation transitions.

#### Scenario: Navigating views
- **WHEN** a user interacts with navigation controls
- **THEN** the application transitions smoothly to the designated view component
### Requirement: Configurable Subpath Base Hosting
The frontend build and router configuration SHALL support a configurable base path via `VITE_BASE_PATH` (defaulting to `/`). Vue Router MUST initialize HTML5 history using `import.meta.env.BASE_URL` so route links, programmatic navigation, and static assets resolve accurately when hosted under a subpath such as `/criptofolio/`.

#### Scenario: Default root hosting
- **GIVEN** `VITE_BASE_PATH` is unset
- **WHEN** the frontend is built and served from `/`
- **THEN** `import.meta.env.BASE_URL` resolves to `/`
- **AND** navigation across `/`, `/tax`, and `/settings` functions without path prefix mismatches

#### Scenario: Subpath hosting deployment
- **GIVEN** `VITE_BASE_PATH=/criptofolio/`
- **WHEN** the frontend is built and served under `/criptofolio/`
- **THEN** router history, navigation links, and bundled assets resolve under `/criptofolio/` without broken references

### Requirement: Static SPA 404 Fallback with Hash Preservation
Static hosting builds SHALL include a `404.html` SPA fallback that redirects direct subpath requests back to the application entry point while preserving the target route path, query parameters, and `#hash` anchor fragments without redirect loops.

#### Scenario: Direct navigation to nested route with query parameters
- **GIVEN** the static demo is hosted under `/criptofolio/`
- **WHEN** a visitor loads or refreshes `/criptofolio/tax?tab=report` directly
- **THEN** `404.html` forwards the requested location to the SPA entry point
- **AND** Vue Router resolves `/tax?tab=report` displaying the fiscal report view

#### Scenario: Direct navigation preserving hash anchor
- **GIVEN** the static demo is hosted under `/criptofolio/`
- **WHEN** a visitor opens `/criptofolio/settings#vault-credentials` directly
- **THEN** `404.html` preserves the `#vault-credentials` hash fragment through restoration
- **AND** the Settings view activates the `#vault-credentials` section

#### Scenario: Unrecognized subpath terminates without redirect loops
- **GIVEN** a visitor requests an unrecognized path under `/criptofolio/`
- **WHEN** `404.html` hands off to the SPA entry point
- **THEN** the application handles the fallback deterministically and MUST NOT enter an infinite redirect loop
