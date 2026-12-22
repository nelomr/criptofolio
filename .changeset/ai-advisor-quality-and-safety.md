---
"@criptofolio/shared-types": minor
"@criptofolio/backend": minor
"@criptofolio/frontend": minor
---

Add AI Advisor quality evaluation harness, defense-in-depth safety guardrails, metered PII redaction, post-hoc refusal UX fix, and audit log maintenance UI:

- Add backward-compatible execution profile safety settings (`moderationEnabled`, `moderationModelId`, `promptInjectionEnabled`, `piiRedactionEnabled`) and strict content-free audit schemas (`advisorMonthlyUsageSchema`, `advisorAuditPurgeResponseSchema`) in `@criptofolio/shared-types`.
- Implement defense-in-depth Mastra guardrails: EN/ES direct `PromptInjectionDetector` input guard, indirect `processToolResult` injection scanner with in-place `messageList` quarantine, chained metered/mixed PII redaction verified across all 25 registered advisor tools (skipped on `local`), and a finish-only `ModerationProcessor` output classifier facade (`ungrounded-investment-claim`, `tax-evasion`).
- Add a 39-case bilingual golden dataset, 5 `@mastra/core/evals` scorers (including pure-string anti-rounding `figureFidelityScorer`), a deterministic mocked-model CI suite with 5 deliberate-break mutation proofs, and an opt-in local `pnpm eval:advisor` CLI writing to gitignored `data/advisor-evals/`.
- Add `GET /api/advisor/usage` and `DELETE /api/advisor/runs` audit maintenance endpoints, fix post-hoc refusal answer clearing in `useAdvisorChat` / `AdvisorTurn`, and add `AdvisorAuditSection` (`AlertDialog` confirmation, tabular mono usage table, EN/ES i18n, and full static demo parity) in Settings.
