# Hierarchical Table Specification

## Purpose

The three-level holdings table and the visual cues that carry tax status.

## Requirements

### Requirement: Render 3-Level Table
The system SHALL display a dynamic data table with three levels of data: Holding Summary, Lots Breakdown, and Lot History. The Level 2 lot rows SHALL render the canonical `OPEN | PARTIAL | CLOSED` status received from the backend and SHALL NOT recompute or re-label it locally. Level 2 SHALL additionally display the accounts currently holding the lot when they differ from its acquiring venue, marking synthetic custody accounts distinctly.

**Level 3 is a merged timeline of two distinct record types**, ordered by date: disposal events from `lot_history_events`, and custody relocations from `lot_custody_entries`. A custody relocation is **not** a `lot_history_event` and never will be — the event policy deliberately emits none for a custody movement, since a movement between the user's own accounts is not a disposal. Reading Level 3 as "the lot's history events" is what made an earlier draft of this requirement unsatisfiable. Disposal rows SHALL render each event's real `disposalType` rather than a universal sale label; relocation rows SHALL render origin and destination with no profit-or-loss figure.

Level 2 answers *where the lot is now*; Level 3 answers *where it has been*. Both are required, and neither substitutes for the other.

#### Scenario: Display main holding rows
- **WHEN** the portfolio data is loaded
- **THEN** the table displays Level 1 rows representing each asset's aggregated balance, average cost, current value, performance, and locations.

#### Scenario: Expand to Lots Breakdown
- **WHEN** the user clicks the expander icon on a Level 1 row
- **THEN** the table fetches and displays the Level 2 rows (Open Tax Lots) directly beneath the main row, showing Date, Qty, Cost Unit, and Status.

#### Scenario: Expand to Lot History
- **WHEN** the user clicks the toggle icon on a Level 2 lot row
- **THEN** the table conditionally renders Level 3 rows (Event History) for that lot, displaying past disposal events, P&L, and tax status.

#### Scenario: Open lot is labelled as open

- **WHEN** a Level 2 row carries `status = 'OPEN'`
- **THEN** the badge MUST read the "open" label
- **AND** the badge MUST NOT use the `profit` variant

#### Scenario: Closed lot is labelled as closed

- **WHEN** a Level 2 row carries `status = 'CLOSED'`
- **THEN** the badge MUST read the "closed/sold" label
- **AND** the row MUST NOT be presented as an open position

#### Scenario: Status is not derived from quantities in the component

- **WHEN** `ExpandedLotsTable.vue` is inspected
- **THEN** it MUST NOT contain a local status derivation comparing `remainingQty` against `originalQty`
- **AND** it MUST consume `lot.status` directly

#### Scenario: Split custody across accounts is shown

- **WHEN** a lot acquired on `Kraken:spot` has 100 units in `Binance` and 79.11 in `ownwallet-XRP`
- **THEN** the Level 2 row MUST display both holding accounts with their quantities
- **AND** MUST retain the acquiring venue as the acquisition location
- **AND** MUST mark the synthetic account distinctly from a real one

#### Scenario: Sub-wallet custody is visible

- **WHEN** part of a lot is held in `Kraken:earn`
- **THEN** the Level 2 row MUST show that the quantity is in the staking sub-wallet

#### Scenario: Fee disposal is not presented as a sale

- **WHEN** a Level 3 event carries `disposalType = 'FEE'`
- **THEN** the row MUST render a fee indicator
- **AND** MUST NOT render a `SELL` label

#### Scenario: Custody movement is rendered as non-taxable

- **WHEN** a Level 3 row represents a custody relocation, sourced from `lot_custody_entries` rather than from `lot_history_events`
- **THEN** it MUST show the origin and destination accounts
- **AND** MUST show no gain or loss figure
- **AND** MUST be marked non-taxable

#### Scenario: Disposals and relocations interleave by date

- **WHEN** a lot was bought, moved to another account, partially sold, and moved again
- **THEN** Level 3 MUST show all four records in chronological order
- **AND** each MUST be visually distinguishable as a disposal or a relocation
- **AND** the sequence MUST read as the lot's custody history, not as two separate lists

#### Scenario: A lot that never moved shows only its disposals

- **WHEN** a lot has no custody entries because nothing relocated it
- **THEN** Level 3 MUST render its disposal events alone
- **AND** MUST NOT render an empty relocation section

### Requirement: Visual Cues for Tax Status
(Previously: Level 2 flagged-lot TLH suppression checked only `MISSING_PRICE` and `NEGATIVE_COST_BASIS`.)

The system SHALL display badges and tooltips to explain specific tax events (e.g., Tax-Loss Harvesting opportunities, non-taxable events). Data-quality flags received from the backend SHALL be surfaced on the affected rows with their severity, no tax-optimisation suggestion SHALL be shown for a lot whose quality flag belongs to `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), and values that were manually assigned SHALL be visually distinguishable from market-sourced values.

#### Scenario: Identify non-taxable event
- **GIVEN** a Level 3 disposal event marked `is_taxable = false`
- **WHEN** the row renders
- **THEN** the system MUST display a `ShieldCheck` icon and a tooltip explaining LIRPF Art. 33.1 rules

#### Scenario: Any untrustworthy-basis flag suppresses tax-loss suggestion
- **GIVEN** a Level 2 lot carrying any flag in `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, or `CURRENCY_MISMATCH`)
- **WHEN** the lot row renders
- **THEN** the tax-loss-harvesting indicator MUST NOT be rendered for that lot
- **AND** a data-quality warning indicator MUST be rendered instead

#### Scenario: Loss detection requires a trustworthy basis
- **GIVEN** a lot whose `unitCost` is zero or negative
- **WHEN** the lot row evaluates profitability
- **THEN** the component MUST NOT classify the lot as profitable or in-loss
- **AND** MUST render the data-quality indicator

#### Scenario: Pending row offers value assignment
- **GIVEN** a lot or event pending manual valuation
- **WHEN** the row renders
- **THEN** it MUST expose an affordance to assign the value
- **AND** the mutation MUST be submitted through a Pinia Colada `useMutation` composable

#### Scenario: Manually assigned value is visually distinct
- **GIVEN** a displayed figure originated from a manual assignment
- **WHEN** the cell renders
- **THEN** it MUST carry an indicator distinguishing it from a market-sourced value and expose the recorded note on hover

#### Scenario: Severity drives the visual weight
- **GIVEN** flags of different severities are present on the same asset
- **WHEN** the indicator prominence is determined
- **THEN** the highest severity MUST govern visual weight

### Requirement: In-Place Cost-Basis Trust States On Level 1 Holding Cells

Level 1 cells (`CostBasisCell.vue`, `avg_cost` column in `columns.ts`, and `PerformanceCell.vue`) SHALL render `HoldingBasisTrust` states in-place within the existing table layout using server-computed figures only (zero frontend currency conversion arithmetic, zero table redesigns, zero added resting `--brand` uses, and zero UI emojis).

#### Scenario: Trusted holding renders standard cells with no trust warning
- **GIVEN** a Level 1 holding with `basisTrust = { kind: 'TRUSTED' }`
- **WHEN** the table row renders
- **THEN** `CostBasisCell`, `avg_cost`, and `PerformanceCell` MUST display their figures without a basis-trust warning badge

#### Scenario: Partial holding displays matched trusted-lot figures with warning badge
- **GIVEN** a Level 1 holding with `basisTrust = { kind: 'PARTIAL', excludedLotCount: 2, flags: ['MISSING_PRICE'] }`
- **WHEN** the table row renders
- **THEN** `CostBasisCell`, `avg_cost`, and `PerformanceCell` MUST render the server-computed trusted-lot figures paired with a compact `text-warning` badge indicating 2 excluded lots
- **AND** the current value cell MUST continue displaying full equity across all open lots

#### Scenario: Untrusted holding withholds basis, average cost, and PnL
- **GIVEN** a Level 1 holding with `basisTrust = { kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['MISSING_FX_RATE'] }`
- **WHEN** the table row renders
- **THEN** `CostBasisCell`, `avg_cost`, and `PerformanceCell` MUST render `—` paired with a compact `text-warning` badge and MUST NOT render `0`, `0.00%`, or fabricated profit
- **AND** the current value cell MUST still render full equity across all open lots
