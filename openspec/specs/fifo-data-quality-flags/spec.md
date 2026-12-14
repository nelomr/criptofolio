# Fifo Data Quality Flags Specification

## Purpose

The canonical data-quality flag vocabulary, and the rule that an unresolvable event is non-taxable and flagged rather than valued at zero.
## Requirements
### Requirement: Canonical Data-Quality Flag Vocabulary

The `@criptofolio/shared-types` package SHALL export `FIFO_QUALITY_FLAGS` as the single source of truth for data-quality values: `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`, `CUSTODY_RESIDUAL`, `UNTRACKED_INFLOW`, `CUSTODY_IMBALANCE`, `NEGATIVE_COST_BASIS`, `ORPHAN_LOT`, `UNKNOWN_TX_TYPE`. The `lot_history_events.quality_flag` column SHALL be constrained to this vocabulary or `NULL`.

#### Scenario: Quality-flag vocabulary is enforced at the persistence boundary

- **WHEN** a `lot_history_event` is materialised with a `quality_flag` value outside the vocabulary
- **THEN** the SQLite `CHECK` constraint MUST reject the write

#### Scenario: Quality flags are typed end to end

- **WHEN** `TaxLotHistoryEvent.qualityFlag` is inspected in the frontend domain model
- **THEN** it MUST be typed as the quality-flag union or `undefined`, never as `string`
- **AND** the existing `flag` field MUST remain separately typed as the fiscal-classification union

#### Scenario: Each quality flag carries a severity

- **WHEN** a quality flag is reported
- **THEN** it MUST carry a severity, with `UNTRACKED_INFLOW` and `NEGATIVE_COST_BASIS` at the highest level and `CUSTODY_RESIDUAL` at the lowest
- **AND** the severity MUST be defined once alongside the vocabulary, not per consumer

#### Scenario: A missing rate ranks as a resolvable reference-data gap

- **WHEN** `MISSING_FX_RATE` is reported
- **THEN** its severity MUST equal that of `MISSING_PRICE`, because both mean a figure is unknown for want of reference data rather than wrong

### Requirement: Unresolvable Events Are Non-Taxable and Flagged

A disposal event whose fiat valuation cannot be determined SHALL be emitted with `is_taxable = 0` and the corresponding flag, and SHALL be excluded from every tax-base aggregation. It SHALL NOT be silently dropped.

#### Scenario: Missing-price fee disposal is excluded from the tax base

- **WHEN** a fee disposal cannot be valued
- **THEN** the event MUST be present in the calculated events with `is_taxable = 0` and `quality_flag = 'MISSING_PRICE'`
- **AND** `getSpanishTaxReport` MUST exclude it from `spotCapitalGains`
- **AND** the event MUST remain visible in the audit trail

#### Scenario: A currency difference is converted, not flagged

- **WHEN** a transaction's `fiat_currency` is `EUR` while its `fee_asset_id` or resolved price series is denominated in `USD`, and a `USD/EUR` rate is resolvable at the transaction's date
- **THEN** the value MUST be converted into the reporting currency per the `fifo-fx-conversion` capability
- **AND** the derived events MUST carry no currency-related quality flag and MUST remain taxable
- **AND** the basis MUST NOT be masked to `0`

#### Scenario: Currency mismatch survives only where conversion is impossible

- **WHEN** a currency difference exists and no rate can be resolved for the pair and date
- **THEN** the derived events MUST carry `quality_flag = 'MISSING_FX_RATE'` and `is_taxable = 0`
- **AND** `CURRENCY_MISMATCH` MUST be reserved for a currency disagreement that conversion cannot address at all — a manual price override stated in a currency other than the transaction's

#### Scenario: Aggregations cannot absorb a NULL into a total

- **WHEN** tax-base totals are computed
- **THEN** they MUST filter on `is_taxable = 1`
- **AND** the count of excluded flagged rows MUST be reported alongside the total

### Requirement: Typed Price Backfill Status on Missing-Price Rows

`MISSING_PRICE` SHALL remain the sole persisted FIFO quality flag in `FIFO_QUALITY_FLAGS` for unpriced events, with zero changes to FIFO matching, lot materialization, or SQLite `CHECK` constraints on `tax_lots` and `lot_history_events`. `@criptofolio/shared-types` SHALL export `PRICE_BACKFILL_ERROR_CLASSES`, `PriceBackfillErrorClass`, the discriminated union `PriceBackfillStatus` (`{ kind: 'pending' } | { kind: 'failed'; attempts: number; lastAttemptAt: string; lastErrorClass: PriceBackfillErrorClass } | { kind: 'resolved'; lastAttemptAt: string }`), and `priceBackfillStatusSchema`. `GetFiscalIntegrityUseCase` SHALL enrich every `MISSING_PRICE` row with `backfill_status` using `IPriceBackfillStatusPort` without on-read network fetches, matching persisted attempts by `asset_id` or `symbol`.

#### Scenario: Missing-price row without persisted attempt resolves to pending
- **GIVEN** a `MISSING_PRICE` data-quality row whose asset has no record in `IPriceBackfillStatusPort`
- **WHEN** `GetFiscalIntegrityUseCase` builds the fiscal integrity report
- **THEN** the row MUST retain `quality_flag = 'MISSING_PRICE'` and carry `backfill_status = { kind: 'pending' }`
- **AND** no synchronous price fetch MUST be triggered

#### Scenario: Missing-price row with persisted failure resolves to failed with metadata
- **GIVEN** a `MISSING_PRICE` row whose `asset_id` or `symbol` matches a persisted `'failed'` attempt with `attempts = 3`, `last_attempt_at`, and `last_error_class = 'PAIR_UNSUPPORTED'`
- **WHEN** `GetFiscalIntegrityUseCase` builds the fiscal integrity report
- **THEN** the row MUST carry `backfill_status = { kind: 'failed', attempts: 3, lastAttemptAt, lastErrorClass: 'PAIR_UNSUPPORTED' }`

#### Scenario: Missing-price row with persisted resolved attempt resolves to resolved until rebuild
- **GIVEN** a `MISSING_PRICE` row in stale materialized lots whose asset has a persisted `'resolved'` attempt
- **WHEN** `GetFiscalIntegrityUseCase` builds the fiscal integrity report prior to recalculation
- **THEN** the row MUST carry `backfill_status = { kind: 'resolved', lastAttemptAt }`

#### Scenario: Non-missing-price rows omit backfill_status and FIFO vocabulary stays unchanged
- **GIVEN** data-quality rows carrying flags other than `MISSING_PRICE` (such as `MISSING_FX_RATE` or `CUSTODY_RESIDUAL`)
- **WHEN** `GetFiscalIntegrityUseCase` builds the fiscal integrity report
- **THEN** those rows MUST omit `backfill_status`
- **AND** `FIFO_QUALITY_FLAGS` MUST preserve its exact 9-member vocabulary

### Requirement: AI Advisor Fiscal Integrity Row Schema Compatibility

The AI Advisor `fiscalIntegrityRowsTool` `.strict()` row schema SHALL accept optional `backfill_status` validated by `priceBackfillStatusSchema` so enriched `MISSING_PRICE` rows validate cleanly while unknown properties remain rejected.

#### Scenario: Advisor tool validates enriched MISSING_PRICE rows under strict mode
- **GIVEN** `GetFiscalIntegrityUseCase` returns a `MISSING_PRICE` group whose rows include a valid `backfill_status` union member
- **WHEN** `fiscalIntegrityRowsTool` validates and serializes the group rows
- **THEN** validation MUST succeed and preserve `backfill_status` in the tool output

#### Scenario: Advisor tool rejects invalid backfill_status or unexpected row keys
- **GIVEN** a row payload containing an invalid `backfill_status` shape or an unrecognized extra key
- **WHEN** `fiscalIntegrityRowsTool` validates the row under `.strict()`
- **THEN** schema validation MUST fail
### Requirement: Canonical Untrustworthy Basis Flag Subset

`@criptofolio/shared-types` SHALL export `UNTRUSTWORTHY_BASIS_FLAGS` (`['NEGATIVE_COST_BASIS', 'MISSING_PRICE', 'MISSING_FX_RATE', 'CURRENCY_MISMATCH'] as const`), the `UntrustworthyBasisFlag` union type, and the `isUntrustworthyBasisFlag(flag)` helper as a strict subset of `FIFO_QUALITY_FLAGS`. `FIFO_QUALITY_FLAGS` SHALL preserve its exact 9-member vocabulary and existing SQLite `CHECK` constraints without modification.

#### Scenario: Untrustworthy basis subset preserves the 9-member FIFO vocabulary
- **GIVEN** the exported `FIFO_QUALITY_FLAGS` and `UNTRUSTWORTHY_BASIS_FLAGS` constants in `@criptofolio/shared-types`
- **WHEN** every member of `UNTRUSTWORTHY_BASIS_FLAGS` is checked against `FIFO_QUALITY_FLAGS`
- **THEN** every member MUST belong to `FIFO_QUALITY_FLAGS`
- **AND** `FIFO_QUALITY_FLAGS` MUST retain its exact 9 members in unchanged order

#### Scenario: Helper classifies basis-invalidating flags exclusively
- **GIVEN** all members of `FIFO_QUALITY_FLAGS` plus `null` and `undefined`
- **WHEN** `isUntrustworthyBasisFlag` is evaluated for each value
- **THEN** it MUST return `true` only for `NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, and `CURRENCY_MISMATCH`
- **AND** it MUST return `false` for `CUSTODY_RESIDUAL`, `UNTRACKED_INFLOW`, `CUSTODY_IMBALANCE`, `ORPHAN_LOT`, `UNKNOWN_TX_TYPE`, `null`, and `undefined`
