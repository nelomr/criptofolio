---
"@criptofolio/shared-types": minor
"@criptofolio/database": minor
"@criptofolio/core-domain": minor
"@criptofolio/backend": minor
"@criptofolio/frontend": minor
---

Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

- Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
- Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
- Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
- Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).
