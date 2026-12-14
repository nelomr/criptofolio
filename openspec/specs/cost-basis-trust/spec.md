# Cost Basis Trust Specification

## Purpose

Canonical open-lot cost-basis trustworthiness rule, DuckDB `v_open_tax_lots` view, `HoldingBasisTrust` union, and matched lot-set unrealized PnL invariants across holdings, KPIs, scenarios, and the AI Advisor.

## Requirements

### Requirement: Canonical Untrustworthy Cost-Basis Flag Set

`@criptofolio/shared-types` SHALL export `UNTRUSTWORTHY_BASIS_FLAGS = ['NEGATIVE_COST_BASIS', 'MISSING_PRICE', 'MISSING_FX_RATE', 'CURRENCY_MISMATCH'] as const`, `UntrustworthyBasisFlag`, and `isUntrustworthyBasisFlag(flag)`. Every other `FIFO_QUALITY_FLAGS` member (`CUSTODY_RESIDUAL`, `UNTRACKED_INFLOW`, `CUSTODY_IMBALANCE`, `ORPHAN_LOT`, `UNKNOWN_TX_TYPE`) and `null`/`undefined` SHALL evaluate as trustworthy.

#### Scenario: Basis-invalidating flags evaluate as untrustworthy
- **GIVEN** a flag equal to `NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, or `CURRENCY_MISMATCH`
- **WHEN** `isUntrustworthyBasisFlag(flag)` runs
- **THEN** it MUST return `true`

#### Scenario: Non-basis flags and null evaluate as trustworthy
- **GIVEN** `CUSTODY_RESIDUAL`, `UNTRACKED_INFLOW`, `CUSTODY_IMBALANCE`, `ORPHAN_LOT`, `UNKNOWN_TX_TYPE`, `null`, or `undefined`
- **WHEN** `isUntrustworthyBasisFlag(flag)` runs
- **THEN** it MUST return `false`

### Requirement: DuckDB Open Tax Lots View Exposes Basis Trust Without Altering FIFO

DuckDB SHALL publish a non-materialized view `v_open_tax_lots` over `v_calculated_tax_lots` (`WHERE status IN ('OPEN', 'PARTIAL')`) exposing boolean `is_basis_trustworthy` derived from `UNTRUSTWORTHY_BASIS_FLAGS`. Open-lot analytics and KPI adapters SHALL read `v_open_tax_lots` without local hardcoded flag lists. The FIFO chain (`v_flattened_fifo_events`, `v_acquisitions`, `v_disposals`, `v_fifo_matches`, `v_calculated_tax_lots`, `v_calculated_lot_history_events`) SHALL remain unchanged.

#### Scenario: View partitions open lots by basis trust and omits closed lots
- **GIVEN** `v_calculated_tax_lots` has `CLOSED` lots, clean open lots, `CUSTODY_RESIDUAL` open lots, and open lots with each of the four `UNTRUSTWORTHY_BASIS_FLAGS`
- **WHEN** `v_open_tax_lots` is queried
- **THEN** `CLOSED` lots MUST be excluded, clean and `CUSTODY_RESIDUAL` lots MUST report `is_basis_trustworthy = true`, and all four untrustworthy flags MUST report `is_basis_trustworthy = false`

#### Scenario: FIFO lot ordering and realized gains remain invariant
- **GIVEN** a ledger with flagged and unflagged open and closed lots
- **WHEN** `v_open_tax_lots` is created and queried
- **THEN** `v_calculated_tax_lots` and `v_calculated_lot_history_events` MUST preserve identical lot ordering, matches, and realized gains

### Requirement: Per-Holding Cost-Basis Trust Discriminated Union

`@criptofolio/shared-types` SHALL export `HoldingBasisTrust` and `holdingBasisTrustSchema` discriminated on `kind`:
- `{ kind: 'TRUSTED' }`: all open lots are trustworthy;
- `{ kind: 'PARTIAL'; excludedLotCount: number; flags: UntrustworthyBasisFlag[] }`: >=1 trustworthy and >=1 untrustworthy open lot (`excludedLotCount >= 1`, deduplicated non-empty `flags`);
- `{ kind: 'UNTRUSTED'; excludedLotCount: number; flags: UntrustworthyBasisFlag[] }`: 0 trustworthy and >=1 untrustworthy open lot.

#### Scenario: Trust arm matches open-lot composition
- **GIVEN** three open holdings: 2 clean lots, 1 clean + 2 `MISSING_PRICE` lots, and 1 `NEGATIVE_COST_BASIS` lot
- **WHEN** `HoldingBasisTrust` is built for each
- **THEN** they MUST resolve to `{ kind: 'TRUSTED' }`, `{ kind: 'PARTIAL', excludedLotCount: 2, flags: ['MISSING_PRICE'] }`, and `{ kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['NEGATIVE_COST_BASIS'] }`

#### Scenario: Schema rejects invalid union payloads
- **GIVEN** `{ kind: 'PARTIAL', excludedLotCount: 0, flags: [] }` or `{ kind: 'TRUSTED', excludedLotCount: 1 }`
- **WHEN** `holdingBasisTrustSchema.safeParse` runs
- **THEN** validation MUST fail

### Requirement: Matched Lot-Set Unrealized PnL And Full Equity

Across holdings, KPIs, and advisor summaries, `totalEquity` (and holding market value) SHALL cover all open lots, while cost basis, average unit cost, `totalUnrealizedPnl`, `totalRoiFiat`, and `totalRoiPercent` SHALL cover only the matched trustworthy subset (`trustedEquity - trustedCostBasis`). When zero trustworthy open lots exist (`UNTRUSTED`), those basis and PnL/ROI fields SHALL be `null`, never `0`.

#### Scenario: Partial holding matches trusted equity against trusted basis
- **GIVEN** 1 clean BTC @ 50,000 + 1 `MISSING_PRICE` BTC at live price 60,000
- **WHEN** holding valuation runs
- **THEN** market value MUST be 120,000, cost basis 50,000, avg unit cost 50,000, unrealized PnL 10,000, and `basisTrust` `PARTIAL` (`excludedLotCount: 1`)

#### Scenario: Untrusted holding retains market value and withholds PnL and basis
- **GIVEN** 1,250 HBAR carrying `MISSING_PRICE` at live price 0.20
- **WHEN** holding valuation runs
- **THEN** market value MUST be 250, `basisTrust` `UNTRUSTED`, and cost basis, avg unit cost, and unrealized PnL MUST be `null`, never `0` or 250
