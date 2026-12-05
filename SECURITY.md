# Security Policy

Criptofolio stores exchange API keys in a local encrypted vault and processes personal financial data, so security reports are taken seriously.

## Supported versions

Only the latest release and `main` receive security fixes.

## Reporting a vulnerability

**Do not open a public issue or pull request.** Report it privately through [GitHub Security Advisories](https://github.com/nelomr/criptofolio/security/advisories/new).

Please include:

- A description of the issue and its impact.
- Steps to reproduce or a proof of concept.
- The affected version or commit.

You will get an acknowledgement as soon as possible. Once a fix is released, the advisory will be published and you will be credited unless you prefer otherwise.

## Scope

In scope: the secrets vault, credential handling, data leaving the user's machine, injection in ingestion or the AI advisor, and dependency vulnerabilities that are exploitable in Criptofolio.

Out of scope: issues that need an already compromised machine, and self-hosted deployments exposed to the internet against the documentation.
