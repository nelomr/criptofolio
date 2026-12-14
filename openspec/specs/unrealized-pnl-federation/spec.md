# Unrealized Pnl Federation Specification

## Purpose

Injecting market data through the Appender API, and computing unrealized PnL from it.

## Requirements

### Requirement: Market Data Injection via Appender API
The Infrastructure layer SHALL inject real-time market prices into the ephemeral DuckDB instance (using the DuckDB Node Appender API or equivalent high-speed ingestion) before calculating unrealized performance.

#### Scenario: Passing live asset prices
- **WHEN** the frontend requests current portfolio equity
- **THEN** the backend fetches live prices from the external oracle and pushes them into a temporary DuckDB structure (e.g., `live_prices`)

### Requirement: Unrealized PnL Calculation
(Previously: summed `converted_basis` across all open lots with no `quality_flag` filter, dividing cost by total quantity and subtracting it from all-lots equity.)

`DuckDbPortfolioAnalyticsAdapter.getHoldingsSnapshot()` SHALL read open lots exclusively from `v_open_tax_lots` joined with injected live market data, aggregating trustworthy (`is_basis_trustworthy = TRUE`) and untrustworthy (`is_basis_trustworthy = FALSE`) open lots separately per asset. `current_value_fiat` SHALL cover all open lots. Each holding SHALL emit `basisTrust` (`HoldingBasisTrust`):
- `TRUSTED`: `total_cost_fiat`, `avg_unit_cost`, and `unrealized_pnl_fiat` cover all open lots;
- `PARTIAL`: `total_cost_fiat`, `avg_unit_cost` (`trusted_cost / trusted_qty`), and `unrealized_pnl_fiat` (`trusted_qty * live_price - trusted_cost`) cover only trustworthy open lots;
- `UNTRUSTED`: `total_cost_fiat`, `avg_unit_cost`, and `unrealized_pnl_fiat` SHALL be `null` (never `'0'` or fabricated gain).

Portfolio summary aggregation (`sumValuedHoldings` / `GetPortfolioSummaryUseCase`) SHALL sum full `totalEquity` across all valued holdings and compute `totalUnrealizedPnl` strictly as `trustedEquity - trustedCostBasis` (`null` when zero trustworthy valued lots exist alongside untrusted lots).

#### Scenario: Computing active holding gains for a trusted holding
- **GIVEN** the user holds 2 clean ETH with an aggregated cost basis of 3,000 and injected live price 2,000 per ETH
- **WHEN** `getHoldingsSnapshot()` executes
- **THEN** the engine MUST output `current_value_fiat = 4000`, `avg_unit_cost = 1500`, `unrealized_pnl_fiat = 1000`, and `basisTrust = { kind: 'TRUSTED' }`

#### Scenario: Partial holding excludes flagged lots from basis, average cost, and PnL
- **GIVEN** the user holds 1 clean BTC bought at 50,000 and 1 `MISSING_PRICE` BTC at live price 60,000
- **WHEN** `getHoldingsSnapshot()` executes
- **THEN** `current_value_fiat` MUST be 120,000
- **AND** `total_cost_fiat` MUST be 50,000, `avg_unit_cost` MUST be 50,000, `unrealized_pnl_fiat` MUST be 10,000, and `basisTrust` MUST be `{ kind: 'PARTIAL', excludedLotCount: 1, flags: ['MISSING_PRICE'] }`

#### Scenario: Untrusted holding retains market value and withholds basis and PnL
- **GIVEN** the user holds 100 SOL across open lots all flagged `CURRENCY_MISMATCH` at live price 150
- **WHEN** `getHoldingsSnapshot()` executes
- **THEN** `current_value_fiat` MUST be 15,000 and `basisTrust` MUST be `{ kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['CURRENCY_MISMATCH'] }`
- **AND** `total_cost_fiat`, `avg_unit_cost`, and `unrealized_pnl_fiat` MUST be `null`

#### Scenario: Portfolio summary totals match trusted lots without leaking flagged equity
- **GIVEN** a portfolio holding 1 clean ETH (cost 2,000, value 3,000) and 1 `MISSING_FX_RATE` ETH (value 3,000)
- **WHEN** `GetPortfolioSummaryUseCase` aggregates summary totals
- **THEN** `totalEquity` MUST be 6,000 and `totalUnrealizedPnl` MUST be 1,000, never 4,000

### Requirement: No Lag-Hedge Union Over Raw Ledger Lots

`DuckDbPortfolioAnalyticsAdapter` SHALL read open lots exclusively from `v_open_tax_lots` and SHALL NOT perform any `UNION ALL` fallback query against `ledger.tax_lots`.

#### Scenario: External open lot is counted exactly once after derived-chain rebuild
- **GIVEN** a ledger containing an external open deposit lot in `ledger.tax_lots` and a rebuilt derived chain
- **WHEN** `DuckDbPortfolioAnalyticsAdapter.getHoldingsSnapshot()` executes
- **THEN** the external lot quantity and cost basis MUST be counted exactly once

#### Scenario: Static guardrail enforces absence of raw lag hedge
- **GIVEN** the `NoLagHedge.spec.ts` architectural guardrail suite
- **WHEN** `DuckDbPortfolioAnalyticsAdapter.ts` is inspected
- **THEN** it MUST contain zero `UNION ALL` queries against `ledger.tax_lots`
