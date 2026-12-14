# Asset Details Modal Specification

## Purpose

The per-asset modal: its rendering, and the active lots and sales history it shows.

## Requirements

### Requirement: Render Asset Details Modal
The system SHALL display a modal detailing the full FIFO heritage of a specific asset when requested.

#### Scenario: Open modal for asset
- **WHEN** the user clicks to view full details for an asset like "BTC"
- **THEN** the modal opens with a glassmorphism overlay and displays the asset symbol, icon, and summary metrics (Total Balance, Cost Basis, Market Value, Unrealized P&L).

### Requirement: Display Active Lots and Sales History
The modal SHALL contain separate sections for Active FIFO Lots and Sales History.

#### Scenario: View active lots
- **WHEN** the modal is open
- **THEN** a table showing Acquisition Date, Remaining Amount, Price Paid, Remaining Cost, and Status is visible.

#### Scenario: View sales history
- **WHEN** the modal is open and the asset has past sales
- **THEN** a table showing Disposal Date, Amount Sold, Sale Price, and Gain/Loss is visible.
### Requirement: Cost-Basis Trust States In Token Summary Cards

`TokenSummaryCards.vue` inside the Asset Details Modal SHALL mirror the Level 1 `HoldingBasisTrust` states in-place within the existing Cost Basis and Unrealized P&L summary cards using server-computed figures only, with zero card layout redesigns, zero added resting `--brand` uses, zero UI emojis, and zero frontend currency-conversion arithmetic.

#### Scenario: Trusted asset renders standard summary cards
- **GIVEN** an open asset modal for a holding with `basisTrust = { kind: 'TRUSTED' }`
- **WHEN** `TokenSummaryCards.vue` renders
- **THEN** the Cost Basis and Unrealized P&L cards MUST display their figures without a basis-trust warning badge

#### Scenario: Partial asset shows matched trusted-lot figures and excluded-lot badge
- **GIVEN** an open asset modal for a holding with `basisTrust = { kind: 'PARTIAL', excludedLotCount: 2, flags: ['MISSING_PRICE'] }`
- **WHEN** `TokenSummaryCards.vue` renders
- **THEN** the Cost Basis and Unrealized P&L cards MUST display the server-computed trusted-lot figures paired with a compact `text-warning` badge reporting 2 excluded lots
- **AND** the Market Value card MUST continue displaying full equity across all open lots

#### Scenario: Untrusted asset withholds cost basis and unrealized PnL
- **GIVEN** an open asset modal for a holding with `basisTrust = { kind: 'UNTRUSTED', excludedLotCount: 1, flags: ['NEGATIVE_COST_BASIS'] }`
- **WHEN** `TokenSummaryCards.vue` renders
- **THEN** the Cost Basis and Unrealized P&L cards MUST display `—` paired with a compact `text-warning` badge and MUST NOT display `0`, `0.00%`, or fabricated profit
- **AND** the Market Value card MUST continue displaying full equity across all open lots

#### Scenario: Summary card trust badges respect visual guardrails
- **GIVEN** `TokenSummaryCards.vue` renders a `PARTIAL` or `UNTRUSTED` holding
- **WHEN** the rendered markup and styling tokens are inspected
- **THEN** trust badges MUST use semantic warning tokens (`text-warning`) with zero added resting `--brand` uses and zero UI emojis
