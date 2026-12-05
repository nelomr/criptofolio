# Contributing to Criptofolio

Thanks for considering a contribution. Criptofolio is open to pull requests, and every one of them is read. Please read this guide before you start: it will save us both time.

## How this project is run

Criptofolio is a **maintainer-led** project with a single maintainer, [@nelomr](https://github.com/nelomr), who decides its direction and is the only person who approves and merges pull requests.

A pull request is merged when it:

1. **Adds clear value** for Criptofolio's users, and
2. **Fits the product direction**: local-first, privacy-first, single-user, auditable financial precision, and strict Hexagonal Architecture (see [ROADMAP.md](ROADMAP.md) and [DESIGN.md](DESIGN.md)).

Good code that does not fit the direction can still be declined. If that happens, it is not a judgement on the quality of your work, and the AGPL-3.0 license lets you keep it in your own fork.

There is no response-time guarantee. Small, focused, well-explained pull requests get reviewed first.

## Before you write code: open an issue first

For anything beyond a small fix, **open an issue and wait for a maintainer response before you start**. That way you know the change is wanted before you spend time on it.

| Change | Issue first? |
| --- | --- |
| Typo, broken link, docs clarification | No, open the PR directly |
| Bug fix with a clear reproduction | Recommended |
| New feature, UI change, behaviour change | **Required** |
| New exchange, wallet, market-data provider or CSV source format | **Required** (use the *Integration proposal* template) |
| New runtime dependency | **Required** |
| Refactor, architecture or tooling change | **Required** |
| Changes to tax logic (FIFO, IRPF, cost basis) | **Required** |

Pull requests that need an issue and arrive without an approved one may be closed without review.

## What is welcome

- Bug fixes with a failing test that the fix makes pass.
- New CSV source format profiles, with anonymised sample files.
- Accuracy improvements to the tax engine, backed by the official AEAT source.
- Test coverage for untested paths.
- Documentation and translations (English and Spanish).
- Performance improvements with before/after measurements.

## What will be declined

- Telemetry, analytics, tracking or "phone home" behaviour of any kind.
- Features that send portfolio data, balances, addresses or keys to third parties by default.
- Multi-user, account or SaaS features.
- Large rewrites, reformatting or dependency churn with no issue behind them.
- Changes that put business logic in adapters, routes or Vue components instead of the domain and application layers.
- Floating-point arithmetic on financial amounts (use `PreciseAmount`).
- Pull requests that mix unrelated changes.

## Third-party, vendor and SDK contributions

Contributions from companies and from authors of exchange SDKs, APIs or data services are welcome, under these extra rules:

1. **Disclose your affiliation.** Say in the PR description if you work for, maintain or are paid by the project, SDK or service the change introduces or promotes.
2. **No affiliate, referral, broker or partner identifiers.** No referral links, broker IDs, rebate codes, `clientOrderId` prefixes or anything else that earns anyone revenue from Criptofolio's users. This includes defaults that can be changed in config.
3. **No telemetry or extra network calls.** An SDK must not report usage, fetch remote config or contact any host other than the exchange API the user enabled.
4. **Behind a port, never in the domain.** Integrations are implemented as adapters behind the existing ports in `apps/backend/src/core/domain/ports`. Domain and application code must not import a vendor SDK.
5. **A new dependency must earn its place.** Existing adapters talk to exchanges directly with `fetch` and `ws`, validated by Zod schemas. Explain why that is not enough, and show that the package is actively maintained, has a license compatible with AGPL-3.0, has a small install footprint and runs no install scripts. Replacing a working native adapter with an SDK is unlikely to be accepted unless it fixes a real, demonstrated problem.
6. **No branding or promotion.** No logos, badges, "powered by" text or links to the vendor in the UI, README or docs, beyond a factual mention where the dependency is documented.
7. **Read-only by design.** Criptofolio only reads data from exchanges. Integrations must work with read-only API keys and must never place orders, withdraw or move funds.

## Contributor License Agreement (CLA)

All code contributions require agreement to the [Contributor License Agreement](CLA.md). You agree by ticking the CLA checkbox in the pull request template. Pull requests without that agreement will not be merged.

## Development workflow

### Setup

Requirements: Node `>=24.16.0` (see `.nvmrc`) and pnpm `>=11.8.0`.

```bash
pnpm install
pnpm run dev:full
```

See [README.md](README.md) for the full setup, environment variables and seed data.

### Branches

Fork the repository and create a branch from `main` with a descriptive name:

```
feat/bitvavo-csv-profile
fix/fifo-transfer-fee-rounding
docs/vault-setup
```

### Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) and are checked by commitlint (`.commitlintrc.json`):

- Allowed types: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `chore`, `style`, `ci`, `revert`.
- Lower-case subject, at most 100 characters.
- Example: `fix(ingestion): keep fee asset when kraken row has zero fee`.

Pull requests are squash-merged, so the **PR title must also be a valid Conventional Commit**: it becomes the commit message on `main`.

### Changesets

If your change affects users (a feature, fix or behaviour change), add a changeset:

```bash
pnpm changeset
```

Docs, tests and internal refactors do not need one.

### Quality gate

Run these before opening the PR. CI runs the same checks and must be green:

```bash
pnpm run typecheck
pnpm run test
```

CI also runs a gitleaks scan over the full history. **Never commit API keys, real exchange exports, wallet addresses or personal financial data**, not even in tests. Use anonymised fixtures.

### Architecture rules

- Domain (`core/domain`) has no framework, I/O or vendor imports.
- Use cases (`core/application`) depend on ports, not on adapters.
- Adapters (`core/infrastructure/adapters`) implement ports and are wired in `core/infrastructure/di`.
- External input is validated with Zod at the edge (shared schemas live in `packages/shared-types`).
- Financial amounts are `PreciseAmount`; arbitrary-precision math stays in application and infrastructure code.
- Every behaviour change ships with tests.

See [docs/architecture.md](docs/architecture.md) for details.

## Opening the pull request

- Keep it small and focused on one concern. Split large work into a series of PRs.
- Fill in the pull request template completely. PRs with an empty or deleted template will be closed.
- Link the issue it resolves (`Closes #123`).
- Explain **why**, not only what. Include evidence: a failing test, logs, API responses, screenshots for UI changes.
- Keep the PR up to date with `main` and respond to review comments. PRs inactive for 30 days after a review may be closed.

## AI-assisted contributions

Using AI tools is fine. You are responsible for every line you submit: you must understand it, have run it and be able to explain it in review. Say in the PR if a substantial part was generated.

## Reporting bugs and suggesting features

Use the [issue templates](https://github.com/nelomr/criptofolio/issues/new/choose). Search existing issues first.

## Security

Do not report vulnerabilities in public issues or pull requests. Follow [SECURITY.md](SECURITY.md).

## License

Criptofolio is licensed under [AGPL-3.0-only](LICENSE). By contributing you agree to the [CLA](CLA.md).
