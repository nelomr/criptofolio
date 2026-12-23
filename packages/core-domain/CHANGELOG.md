# @criptofolio/core-domain

## 0.2.1

### Patch Changes

- Updated dependencies [[`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6)]:
  - @criptofolio/shared-types@0.5.0

## 0.2.0

### Minor Changes

- [`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3) Thanks [@nelomr](https://github.com/nelomr)! - Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

  - Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
  - Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
  - Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
  - Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).

### Patch Changes

- Updated dependencies [[`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3)]:
  - @criptofolio/shared-types@0.4.0

## 0.1.2

### Patch Changes

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0

## 0.1.0

Initial public release.
