# Changelog

All notable changes to **Criptofolio** are documented here.
Format follows [Conventional Commits](https://www.conventionalcommits.org) and [Semantic Versioning](https://semver.org).

## [0.6.0](https://github.com/nelomr/criptofolio/releases/tag/v0.6.0) (2026-12-22)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.6.0)

**Minor Changes**

- [`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6) Thanks [@nelomr](https://github.com/nelomr)! - Add AI Advisor quality evaluation harness, defense-in-depth safety guardrails, metered PII redaction, post-hoc refusal UX fix, and audit log maintenance UI:

  - Add backward-compatible execution profile safety settings (`moderationEnabled`, `moderationModelId`, `promptInjectionEnabled`, `piiRedactionEnabled`) and strict content-free audit schemas (`advisorMonthlyUsageSchema`, `advisorAuditPurgeResponseSchema`) in `@criptofolio/shared-types`.
  - Implement defense-in-depth Mastra guardrails: EN/ES direct `PromptInjectionDetector` input guard, indirect `processToolResult` injection scanner with in-place `messageList` quarantine, chained metered/mixed PII redaction verified across all 25 registered advisor tools (skipped on `local`), and a finish-only `ModerationProcessor` output classifier facade (`ungrounded-investment-claim`, `tax-evasion`).
  - Add a 39-case bilingual golden dataset, 5 `@mastra/core/evals` scorers (including pure-string anti-rounding `figureFidelityScorer`), a deterministic mocked-model CI suite with 5 deliberate-break mutation proofs, and an opt-in local `pnpm eval:advisor` CLI writing to gitignored `data/advisor-evals/`.
  - Add `GET /api/advisor/usage` and `DELETE /api/advisor/runs` audit maintenance endpoints, fix post-hoc refusal answer clearing in `useAdvisorChat` / `AdvisorTurn`, and add `AdvisorAuditSection` (`AlertDialog` confirmation, tabular mono usage table, EN/ES i18n, and full static demo parity) in Settings.

**Patch Changes**

- Updated dependencies [[`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6)]:
  - @criptofolio/shared-types@0.5.0
  - @criptofolio/core-domain@0.2.1

### ⚙️ Backend (`@criptofolio/backend` @ 0.5.0)

**Minor Changes**

- [`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6) Thanks [@nelomr](https://github.com/nelomr)! - Add AI Advisor quality evaluation harness, defense-in-depth safety guardrails, metered PII redaction, post-hoc refusal UX fix, and audit log maintenance UI:

  - Add backward-compatible execution profile safety settings (`moderationEnabled`, `moderationModelId`, `promptInjectionEnabled`, `piiRedactionEnabled`) and strict content-free audit schemas (`advisorMonthlyUsageSchema`, `advisorAuditPurgeResponseSchema`) in `@criptofolio/shared-types`.
  - Implement defense-in-depth Mastra guardrails: EN/ES direct `PromptInjectionDetector` input guard, indirect `processToolResult` injection scanner with in-place `messageList` quarantine, chained metered/mixed PII redaction verified across all 25 registered advisor tools (skipped on `local`), and a finish-only `ModerationProcessor` output classifier facade (`ungrounded-investment-claim`, `tax-evasion`).
  - Add a 39-case bilingual golden dataset, 5 `@mastra/core/evals` scorers (including pure-string anti-rounding `figureFidelityScorer`), a deterministic mocked-model CI suite with 5 deliberate-break mutation proofs, and an opt-in local `pnpm eval:advisor` CLI writing to gitignored `data/advisor-evals/`.
  - Add `GET /api/advisor/usage` and `DELETE /api/advisor/runs` audit maintenance endpoints, fix post-hoc refusal answer clearing in `useAdvisorChat` / `AdvisorTurn`, and add `AdvisorAuditSection` (`AlertDialog` confirmation, tabular mono usage table, EN/ES i18n, and full static demo parity) in Settings.

**Patch Changes**

- Updated dependencies [[`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6)]:
  - @criptofolio/shared-types@0.5.0
  - @criptofolio/core-domain@0.2.1
  - @criptofolio/database@0.3.1

### 🧠 Core Domain (`@criptofolio/core-domain` @ 0.2.1)

**Patch Changes**

- Updated dependencies [[`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6)]:
  - @criptofolio/shared-types@0.5.0

### 🗄️ Database (`@criptofolio/database` @ 0.3.1)

**Patch Changes**

- Updated dependencies [[`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6)]:
  - @criptofolio/shared-types@0.5.0

### 📦 Shared Types (`@criptofolio/shared-types` @ 0.5.0)

**Minor Changes**

- [`90f47de`](https://github.com/nelomr/criptofolio/commit/90f47def784b65dde94fb29f72f5658514d2dfb6) Thanks [@nelomr](https://github.com/nelomr)! - Add AI Advisor quality evaluation harness, defense-in-depth safety guardrails, metered PII redaction, post-hoc refusal UX fix, and audit log maintenance UI:

  - Add backward-compatible execution profile safety settings (`moderationEnabled`, `moderationModelId`, `promptInjectionEnabled`, `piiRedactionEnabled`) and strict content-free audit schemas (`advisorMonthlyUsageSchema`, `advisorAuditPurgeResponseSchema`) in `@criptofolio/shared-types`.
  - Implement defense-in-depth Mastra guardrails: EN/ES direct `PromptInjectionDetector` input guard, indirect `processToolResult` injection scanner with in-place `messageList` quarantine, chained metered/mixed PII redaction verified across all 25 registered advisor tools (skipped on `local`), and a finish-only `ModerationProcessor` output classifier facade (`ungrounded-investment-claim`, `tax-evasion`).
  - Add a 39-case bilingual golden dataset, 5 `@mastra/core/evals` scorers (including pure-string anti-rounding `figureFidelityScorer`), a deterministic mocked-model CI suite with 5 deliberate-break mutation proofs, and an opt-in local `pnpm eval:advisor` CLI writing to gitignored `data/advisor-evals/`.
  - Add `GET /api/advisor/usage` and `DELETE /api/advisor/runs` audit maintenance endpoints, fix post-hoc refusal answer clearing in `useAdvisorChat` / `AdvisorTurn`, and add `AdvisorAuditSection` (`AlertDialog` confirmation, tabular mono usage table, EN/ES i18n, and full static demo parity) in Settings.


## [0.5.0](https://github.com/nelomr/criptofolio/releases/tag/v0.5.0) (2026-12-14)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.5.0)

**Minor Changes**

- [`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3) Thanks [@nelomr](https://github.com/nelomr)! - Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

  - Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
  - Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
  - Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
  - Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).

**Patch Changes**

- Updated dependencies [[`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3)]:
  - @criptofolio/shared-types@0.4.0
  - @criptofolio/core-domain@0.2.0

### ⚙️ Backend (`@criptofolio/backend` @ 0.4.0)

**Minor Changes**

- [`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3) Thanks [@nelomr](https://github.com/nelomr)! - Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

  - Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
  - Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
  - Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
  - Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).

**Patch Changes**

- Updated dependencies [[`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3)]:
  - @criptofolio/shared-types@0.4.0
  - @criptofolio/database@0.3.0
  - @criptofolio/core-domain@0.2.0

### 🧠 Core Domain (`@criptofolio/core-domain` @ 0.2.0)

**Minor Changes**

- [`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3) Thanks [@nelomr](https://github.com/nelomr)! - Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

  - Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
  - Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
  - Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
  - Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).

**Patch Changes**

- Updated dependencies [[`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3)]:
  - @criptofolio/shared-types@0.4.0

### 🗄️ Database (`@criptofolio/database` @ 0.3.0)

**Minor Changes**

- [`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3) Thanks [@nelomr](https://github.com/nelomr)! - Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

  - Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
  - Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
  - Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
  - Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).

**Patch Changes**

- Updated dependencies [[`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3)]:
  - @criptofolio/shared-types@0.4.0

### 📦 Shared Types (`@criptofolio/shared-types` @ 0.4.0)

**Minor Changes**

- [`bb3c435`](https://github.com/nelomr/criptofolio/commit/bb3c435dfb590d7a7586f13e789459704788c9f3) Thanks [@nelomr](https://github.com/nelomr)! - Unify open-lot cost-basis trust across holdings, KPIs, AI Advisor, and Portfolio UI:

  - Export canonical 4-flag `UNTRUSTWORTHY_BASIS_FLAGS` (`NEGATIVE_COST_BASIS`, `MISSING_PRICE`, `MISSING_FX_RATE`, `CURRENCY_MISMATCH`), `isUntrustworthyBasisFlag`, and `.strict()` `HoldingBasisTrust` discriminated union (`TRUSTED` | `PARTIAL` | `UNTRUSTED`) in `@criptofolio/shared-types`.
  - Add `fifo_flag_severity.basis_trustworthy` and non-materialized DuckDB view `v_open_tax_lots` over `v_calculated_tax_lots` (keeping FIFO views and golden snapshots untouched), and remove the stale `ledger.tax_lots` lag hedge in `DuckDbPortfolioAnalyticsAdapter` (guarded by `NoLagHedge.spec.ts`).
  - Match trusted lot sets (`trustedEquity - trustedCostBasis`) for unrealized PnL and ROI across KPIs, holdings, `core-domain` valuation/scenarios (`untrusted_cost_basis` breakeven arm), and `.strict()` AI Advisor tools while preserving full all-lots `totalEquity` and surfacing `excludedFlaggedLots`.
  - Preserve `null` basis/PnL/ROI through `nullableNumericField` schemas in frontend, drop `totalEquityFiat - pnlValue` derivation in `RestCryptoAdapter`, and render `TRUSTED`/`PARTIAL`/`UNTRUSTED` and `excludedFlaggedLots` in-place with neutral `—` placeholders and `text-warning` badges (zero table redesigns, zero added resting `--brand` usage, symmetric EN/ES i18n, and updated static demo fixtures).


## [0.4.0](https://github.com/nelomr/criptofolio/releases/tag/v0.4.0) (2026-12-14)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.4.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0
  - @criptofolio/core-domain@0.1.2

### ⚙️ Backend (`@criptofolio/backend` @ 0.3.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/database@0.2.0
  - @criptofolio/shared-types@0.3.0
  - @criptofolio/core-domain@0.1.2

### 🧠 Core Domain (`@criptofolio/core-domain` @ 0.1.2)

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0

### 🗄️ Database (`@criptofolio/database` @ 0.2.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.

**Patch Changes**

- Updated dependencies [[`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42)]:
  - @criptofolio/shared-types@0.3.0

### 📦 Shared Types (`@criptofolio/shared-types` @ 0.3.0)

**Minor Changes**

- [`35b310f`](https://github.com/nelomr/criptofolio/commit/35b310f0277b890f8195870411932dfbef8aaf42) Thanks [@nelomr](https://github.com/nelomr)! - Add persistent price backfill status visibility for `MISSING_PRICE` fiscal integrity items:

  - Add SQLite migration `011_price_backfill_attempts.sql` (`price_backfill_attempts` `STRICT` table) and `PriceBackfillStatus` discriminated union (`pending` | `failed` | `resolved`) plus `PRICE_BACKFILL_ERROR_CLASSES` in `@criptofolio/shared-types`.
  - Record per-asset price backfill failures and resolutions in `IngestDailyPricesUseCase` (triggering FIFO recalculation when historical candles resolve) and enrich `MISSING_PRICE` integrity rows in `GetFiscalIntegrityUseCase` without altering `DuckDbAdapter` or adding on-read network calls.
  - Sync `GET /api/fiscal/integrity` DTOs and AI Advisor `.strict()` `fiscalIntegrityRowsTool` schemas with optional `backfill_status`.
  - Differentiate transient `pending` vs actionable `failed` `MISSING_PRICE` rows in `IntegrityCard` and `PendingValuesReview` (with outline manual override CTA and zero added resting `--brand` usage), fix unfiltered `spotData` (`id` / `idHash`) lookup in `TaxReportView`, add symmetric EN/ES i18n keys, and showcase both states in static demo fixtures.


## [0.3.0](https://github.com/nelomr/criptofolio/releases/tag/v0.3.0) (2026-12-09)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.3.0)

**Minor Changes**

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0
  - @criptofolio/core-domain@0.1.1

### ⚙️ Backend (`@criptofolio/backend` @ 0.2.0)

**Minor Changes**

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0
  - @criptofolio/core-domain@0.1.1
  - @criptofolio/database@0.1.1

### 🧠 Core Domain (`@criptofolio/core-domain` @ 0.1.1)

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0

### 🗄️ Database (`@criptofolio/database` @ 0.1.1)

**Patch Changes**

- Updated dependencies [[`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5)]:
  - @criptofolio/shared-types@0.2.0

### 📦 Shared Types (`@criptofolio/shared-types` @ 0.2.0)

**Minor Changes**

- [`7109507`](https://github.com/nelomr/criptofolio/commit/7109507aebcd56f669da92aab84653a1f3a8bbb5) Thanks [@nelomr](https://github.com/nelomr)! - - Add opt-in "Remember on this device" vault unlock backed by the OS keyring (`@napi-rs/keyring`, `criptofolio` / `vault_derived_key`) with fail-closed boot-time verification against `vault_metadata.verification_payload`, explicit Lock Vault action, `MOCK_MODE=true` keyring isolation, and static demo parity (`demo_mode`).
  - Fix `LanguageSettings.vue` to reactively sync its language selector once the saved locale hydrates from the backend.


## [0.2.0](https://github.com/nelomr/criptofolio/releases/tag/v0.2.0) (2026-12-08)

### 🖥️ Frontend (`@criptofolio/frontend` @ 0.2.0)

**Minor Changes**

- [`67c8c04`](https://github.com/nelomr/criptofolio/commit/67c8c04f685a07b02dfa39b70877de354e344acb) Thanks [@nelomr](https://github.com/nelomr)! - - Redesign the frontend shell with a collapsible institutional SaaS sidebar (`AppSidebar`), nested quick-jump navigation, and unified `WorkspaceHeader` across Portfolio, Tax Report, and Settings while preserving all existing tables and business logic.
  - Add a zero-backend interactive static demo mode (`VITE_DEMO_MODE=true`) deployed to GitHub Pages with deterministic pre-computed `EUR`/`USD` fixtures, simulated live market ticks, scripted streaming AI Advisor, and Reset Demo control.
  - Improve AI Advisor markdown tables with horizontal scroll containers and `DESIGN.md` light-mode styling, remove the redundant legacy AI Assistant tab from Fiscal Report, and link the live demo from `README.md` / `README.es.md`.
  - Update the backend `dev` script to `--env-file-if-exists=.env` so local development starts cleanly without a manual `.env` file.

### ⚙️ Backend (`@criptofolio/backend` @ 0.1.1)

**Patch Changes**

- [`67c8c04`](https://github.com/nelomr/criptofolio/commit/67c8c04f685a07b02dfa39b70877de354e344acb) Thanks [@nelomr](https://github.com/nelomr)! - - Redesign the frontend shell with a collapsible institutional SaaS sidebar (`AppSidebar`), nested quick-jump navigation, and unified `WorkspaceHeader` across Portfolio, Tax Report, and Settings while preserving all existing tables and business logic.
  - Add a zero-backend interactive static demo mode (`VITE_DEMO_MODE=true`) deployed to GitHub Pages with deterministic pre-computed `EUR`/`USD` fixtures, simulated live market ticks, scripted streaming AI Advisor, and Reset Demo control.
  - Improve AI Advisor markdown tables with horizontal scroll containers and `DESIGN.md` light-mode styling, remove the redundant legacy AI Assistant tab from Fiscal Report, and link the live demo from `README.md` / `README.es.md`.
  - Update the backend `dev` script to `--env-file-if-exists=.env` so local development starts cleanly without a manual `.env` file.


## 0.1.0

Initial public release.
