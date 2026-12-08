# Hexagonal Architecture Specification

## Purpose
Defines the strict implementation details of the Hexagonal Architecture (Ports and Adapters) in the frontend.

## Requirements

### Requirement: Define abstract repository ports
The system SHALL define abstract interfaces for data access (e.g., `ICryptoPortfolioPort`, `ITaxPort`, `ICryptoMetricsPort`) and infrastructure-level interfaces (e.g., `IHttpClient`) exclusively inside the `domain/ports` layer. The `repositories/` folder SHALL NOT exist.

#### Scenario: Interface availability
- **WHEN** a developer attempts to implement a new data adapter
- **THEN** they MUST implement the appropriate interface (e.g. `ICryptoPortfolioPort`) from `domain/ports`

#### Scenario: IHttpClient is a port
- **WHEN** an adapter needs HTTP communication
- **THEN** it SHALL import `IHttpClient` from `@/core/domain/ports/IHttpClient`

#### Scenario: getTokenHistory is fully typed
- **WHEN** `ICryptoPortfolioPort.getTokenHistory(symbol)` is inspected
- **THEN** it SHALL return `Promise<TokenHistoryEntity>` where `TokenHistoryEntity` is a properly defined domain entity containing `lots: TaxLotEntity[]` and `history: Record<string, TaxLotHistoryEvent[]>`

### Requirement: Dependency Injection for adapters
(Previously: The system SHALL resolve which adapter implementation to use at runtime via a Dependency Injection container in `main.ts`, based on environment variables (e.g., `VITE_USE_MOCK` -> `MockCryptoAdapter`). Retired: `MockCryptoAdapter` was removed from `apps/frontend/src/` when development mocks moved exclusively to the BFF layer and static demo mode was introduced via `VITE_DEMO_MODE=true`. The DI setup SHALL include runtime validation and Pinia type augmentation. Infrastructure implementations of domain ports SHALL be named with the `Adapter` suffix and MUST NOT end in `Repository`.)

The system SHALL resolve which adapter implementation to use via the Dependency Injection container based on environment variables, including statically gated lazy-loading via dynamic `import()` of demo adapters when `VITE_DEMO_MODE === 'true'`. The DI setup SHALL include runtime validation and Pinia type augmentation, MUST keep demo adapters excluded from non-demo production bundles, and infrastructure implementations of domain ports SHALL be named with the `Adapter` suffix (e.g., `RestCryptoAdapter.ts`, `DemoPortfolioAdapter.ts`). Implementations MUST NOT end in `Repository`.

#### Scenario: Production environment
- **GIVEN** the application starts with `VITE_DEMO_MODE` unset or not equal to `'true'`
- **WHEN** the DI container initializes
- **THEN** the DI container provides `RestCryptoAdapter` and the standard production adapters for all domain ports

#### Scenario: Static demo environment lazy-loads demo adapters
- **GIVEN** the application starts with `VITE_DEMO_MODE=true`
- **WHEN** the DI container initializes
- **THEN** it dynamically imports and provides in-memory demo adapters for all application ports
- **AND** it SHALL NOT instantiate REST or SSE backend adapters

#### Scenario: Production build excludes demo adapters
- **GIVEN** the application is built with `VITE_DEMO_MODE` unset or not equal to `'true'`
- **WHEN** the static `import.meta.env.VITE_DEMO_MODE === 'true'` branch is evaluated at build time
- **THEN** demo adapter modules SHALL be tree-shaken and excluded from the production bundle

#### Scenario: Runtime injection validation
- **GIVEN** the DI container is configuring Pinia store port bindings
- **WHEN** any `inject()` call returns `undefined` during DI setup
- **THEN** the system SHALL throw a descriptive `Error` identifying which injection key failed

#### Scenario: Pinia DI properties are typed
- **GIVEN** a Pinia store accesses injected port properties
- **WHEN** `$portfolioRepo` or `$taxRepo` (or configured port bindings) is accessed on a Pinia store instance
- **THEN** TypeScript SHALL resolve them to their corresponding domain port interfaces via `PiniaCustomProperties` module augmentation

### Requirement: Domain layer has zero external library imports
All files inside `src/core/domain/` SHALL import only from other domain files, TypeScript built-ins, or ambient declarations. No external npm package (zod, axios, lodash, etc.) SHALL be imported in the domain layer.

#### Scenario: BrandedTypes uses pure TypeScript branding
- **WHEN** `src/core/domain/models/BrandedTypes.ts` is inspected
- **THEN** it SHALL use phantom branding (`T & { readonly __brand: B }`) instead of Zod's `.brand()`
- **AND** Zod-based branded schemas SHALL reside in `src/core/infrastructure/dtos/BrandedTypeSchemas.ts`
### Requirement: Market Data Port Injection
The system SHALL register `IMarketDataPort` in the Dependency Injection container using `MARKET_DATA_PORT_KEY`. Composables and views consuming market data MUST resolve `IMarketDataPort` via dependency injection and SHALL NOT directly instantiate concrete market data adapters.

#### Scenario: Injecting market data port in standard mode
- **GIVEN** `MARKET_DATA_PORT_KEY` is provided by the DI container in non-demo mode
- **WHEN** `useMarketDataFeed` initializes
- **THEN** it resolves the injected production `IMarketDataPort` without directly instantiating `BffMarketDataAdapter`

#### Scenario: Injecting market data port in demo mode
- **GIVEN** `MARKET_DATA_PORT_KEY` is provided by the DI container with the demo market data adapter
- **WHEN** `useMarketDataFeed` initializes
- **THEN** it subscribes to simulated ticks and reads global metrics exclusively through the injected `IMarketDataPort`

#### Scenario: Missing market data port fails loudly
- **GIVEN** `MARKET_DATA_PORT_KEY` has not been provided in the active Vue application context
- **WHEN** `useMarketDataFeed` attempts to inject `IMarketDataPort`
- **THEN** the system SHALL throw a descriptive `Error` identifying `MARKET_DATA_PORT_KEY`
