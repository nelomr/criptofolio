# Fiscal Integrity Specification

## Purpose

Surfacing consistency warnings so an incomplete figure is never presented as complete.

## Requirements

### Requirement: Display Consistency Warnings
(Previously: All `MISSING_PRICE` rows counted as pending review with a manual-value affordance.)

Consistency warnings SHALL come exclusively from the backend data-quality view via a Zod-validated DTO, grouped by canonical quality flag with count, severity, and i18n key, without client-side derivation or blocking portfolio/tax access. Actionable rows requiring manual valuation—including `failed` `MISSING_PRICE` rows—SHALL count in `pendingReview` with an override CTA; `pending` `MISSING_PRICE` rows SHALL render as transient informational status without inflating `pendingReview` or showing an override CTA.

#### Scenario: Integrity issues are detected
- **GIVEN** backend integrity warnings exist
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST show the warning list and health indicator

#### Scenario: Missing price data distinguishes pending from failed backfill
- **GIVEN** backend `MISSING_PRICE` rows with `backfillStatus`
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST show asset/count and tax-base exclusion
- **AND** `failed` rows MUST count in `pendingReview` with an override CTA
- **AND** `pending` rows MUST NOT count in `pendingReview` or show a CTA

#### Scenario: Assigning a value clears the warning
- **GIVEN** an actionable row
- **WHEN** valuation and materialisation complete
- **THEN** `pendingReview` MUST decrease and the row MUST clear

#### Scenario: Positive custody residual is reported at low severity
- **GIVEN** `ownwallet-<ASSET>` has a positive residual beyond fee tolerance
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST report low-severity `CUSTODY_RESIDUAL` (asset/quantity, self-custody or unrecorded fee)

#### Scenario: Untracked inflow is reported at high severity
- **GIVEN** `ownwallet-<ASSET>` has a negative balance
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST report highest-severity `UNTRACKED_INFLOW` (missing cost basis, source-account path)

#### Scenario: Custody imbalance is reported
- **GIVEN** aggregated custody diverges from an account ledger balance
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST report `CUSTODY_IMBALANCE` with account and asset

#### Scenario: Negative cost basis is reported as a data defect
- **GIVEN** a lot carries negative `unit_cost_fiat`
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST report highest-severity `NEGATIVE_COST_BASIS` noting suppressed gains

#### Scenario: Currency mismatch is reported
- **GIVEN** `CURRENCY_MISMATCH` rows exist
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST report both currencies and state no conversion applied

#### Scenario: Retired orphan lots are reported after a rebuild
- **GIVEN** a rebuild soft-deletes orphan lots
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST report retired count under `ORPHAN_LOT`

#### Scenario: Pending recalculation is indicated
- **GIVEN** `needs_recalculation` is `'true'`
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST indicate pending recalculation and offer rebuild

#### Scenario: Clean ledger shows a healthy state
- **GIVEN** zero backend data-quality rows
- **WHEN** `IntegrityCard` renders
- **THEN** it MUST show a healthy indicator and no warnings

#### Scenario: Warnings are fetched and mutated declaratively
- **GIVEN** integrity reads or valuation mutations occur
- **WHEN** the UI calls the backend
- **THEN** it MUST use Pinia Colada `useQuery` and `useMutation`, never a Pinia store

### Requirement: Missing-Price Visual Differentiation, Manual Override CTA, and Demo Fixtures

`IntegrityCard.vue` SHALL add zero `--brand` uses: `pending` uses `bg-info-soft text-info` ("retries automatically, no action needed"); `failed` uses `bg-warning-soft text-warning`, mono `attempts` and `lastAttemptAt`, and `<Button variant="outline">` opening `EditSpotTransactionDialog` focused on `price_fiat` via unfiltered spot lookup by `id` or `idHash`. Static demo fixtures SHALL include both `pending` and `failed` rows.

#### Scenario: Failed CTA opens override dialog across years and ID formats
- **GIVEN** a `failed` `MISSING_PRICE` row (`id` UUID or `idHash`) outside the active year filter
- **WHEN** the user clicks `<Button variant="outline">` in `IntegrityCard.vue`
- **THEN** `EditSpotTransactionDialog` MUST open on the matched unfiltered transaction focused on `price_fiat`

#### Scenario: Static demo showcases both pending and failed states
- **GIVEN** static demo mode is active
- **WHEN** `IntegrityCard.vue` renders fixtures
- **THEN** it MUST show a `pending` row (`bg-info-soft text-info`, no CTA) and a `failed` row (`bg-warning-soft text-warning`, mono `attempts`/`lastAttemptAt`, outline CTA) with zero added `--brand` uses
