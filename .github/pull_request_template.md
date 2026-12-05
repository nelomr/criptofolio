<!--
Thanks for contributing! Please read CONTRIBUTING.md before opening this PR.

- The PR title must be a Conventional Commit, e.g. `fix(ingestion): keep fee asset on zero-fee kraken rows`.
- Features, integrations, new dependencies and refactors need an approved issue first.
- PRs with this template deleted or left empty will be closed.
-->

## Summary

<!-- What does this PR change, and why? Lead with the problem it solves. -->

Closes #

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] New integration (exchange, wallet, market-data provider, CSV source format)
- [ ] Performance improvement
- [ ] Refactor (no behaviour change)
- [ ] Documentation or translation
- [ ] Tests, CI or tooling

## Evidence

<!--
Show that it works and that the problem was real: a failing test that now passes, logs,
API responses, before/after measurements. Screenshots or a short recording for UI changes.
Anonymise all data: no real balances, addresses, keys or exchange exports.
-->

## How to test

<!-- Steps a reviewer can follow to verify the change locally. -->

1.

## Scope and impact

- [ ] This PR does one thing; unrelated changes are left out.
- [ ] Breaking change (API, schema, settings or stored data). Migration path described above.
- [ ] Changes tax calculations (FIFO, cost basis, IRPF). Official source linked above.
- [ ] Adds or upgrades a runtime dependency. Justification and license given above.

## Third-party disclosure

<!-- Required if this PR adds or changes an integration or dependency. -->

- [ ] I am **not** affiliated with any project, SDK or service this PR introduces or promotes.
- [ ] I **am** affiliated (employee, maintainer, partner or paid) with: <!-- name -->

For integrations and new dependencies, I confirm the change:

- [ ] Contains no affiliate, referral, broker, rebate or partner identifiers, not even as config defaults.
- [ ] Adds no telemetry and contacts no host other than the API the user enables.
- [ ] Works with read-only API keys and never places orders or moves funds.
- [ ] Lives in an adapter behind an existing port; domain and application code do not import it.

## Checklist

- [ ] I read [CONTRIBUTING.md](https://github.com/nelomr/criptofolio/blob/main/CONTRIBUTING.md).
- [ ] `pnpm run typecheck` and `pnpm run test` pass locally.
- [ ] I added or updated tests for every behaviour change.
- [ ] I added a changeset (`pnpm changeset`) if users are affected.
- [ ] I updated the docs (EN and ES where applicable).
- [ ] No secrets, real exchange exports, wallet addresses or personal data are included.
- [ ] Parts of this PR were AI-generated, and I have reviewed and tested every line.

## Contributor License Agreement

- [ ] I have read the [CLA](https://github.com/nelomr/criptofolio/blob/main/CLA.md) and agree to its terms for this and future contributions to Criptofolio. **(Required)**
