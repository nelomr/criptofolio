import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const PAGES_WORKFLOW_PATH = resolve(REPO_ROOT, ".github/workflows/pages.yml");

function readWorkflow(): string {
  expect(existsSync(PAGES_WORKFLOW_PATH), "Expected .github/workflows/pages.yml to exist").toBe(
    true,
  );
  return readFileSync(PAGES_WORKFLOW_PATH, "utf8");
}

describe(".github/workflows/pages.yml security & contract guardrails", () => {
  it("triggers only on push to main and workflow_dispatch (no pull_request triggers)", () => {
    const workflow = readWorkflow();

    expect(workflow).toMatch(/^\s*push:\s*$/m);
    expect(workflow).toMatch(/branches:\s*\[\s*main\s*\]|branches:\s*\n\s*-\s*main\b/);
    expect(workflow).toMatch(/^\s*workflow_dispatch:\s*$/m);

    // Threat: PR trigger injection (pull_request / pull_request_target)
    expect(workflow).not.toMatch(/\bpull_request\b/);
    expect(workflow).not.toMatch(/\bpull_request_target\b/);
  });

  it("enforces least-privilege permissions for GitHub Pages OIDC deployment", () => {
    const workflow = readWorkflow();

    expect(workflow).toMatch(/^\s*permissions:\s*$/m);
    expect(workflow).toMatch(/^\s*contents:\s*read\s*$/m);
    expect(workflow).toMatch(/^\s*pages:\s*write\s*$/m);
    expect(workflow).toMatch(/^\s*id-token:\s*write\s*$/m);

    // Threat: over-privileged tokens
    expect(workflow).not.toMatch(/contents:\s*write/);
    expect(workflow).not.toMatch(/write-all/);
    expect(workflow).not.toMatch(/pull-requests:\s*write/);
  });

  it("protects active deployments with non-canceling pages concurrency group", () => {
    const workflow = readWorkflow();

    expect(workflow).toMatch(/^\s*concurrency:\s*$/m);
    expect(workflow).toMatch(/^\s*group:\s*["']?pages["']?\s*$/m);
    expect(workflow).toMatch(/^\s*cancel-in-progress:\s*false\s*$/m);
  });

  it("references zero repository secrets", () => {
    const workflow = readWorkflow();

    expect(workflow).not.toMatch(/\bsecrets\./);
  });

  it("builds the frontend static demo with VITE_DEMO_MODE=true, VITE_BASE_PATH=/criptofolio/, and verifies 404.html", () => {
    const workflow = readWorkflow();

    expect(workflow).toContain("pnpm install --frozen-lockfile");
    expect(workflow).toContain("pnpm --filter @criptofolio/frontend build:demo");
    expect(workflow).toMatch(/VITE_DEMO_MODE:\s*["']?true["']?/);
    expect(workflow).toMatch(/VITE_BASE_PATH:\s*["']?\/criptofolio\/["']?/);
    expect(workflow).toContain("apps/frontend/dist/404.html");
    expect(workflow).toContain("actions/upload-pages-artifact@v3");
    expect(workflow).toMatch(/path:\s*["']?apps\/frontend\/dist["']?/);
  });

  it("deploys to github-pages environment only after the build job succeeds", () => {
    const workflow = readWorkflow();

    expect(workflow).toMatch(/^\s*needs:\s*build\s*$/m);
    expect(workflow).toMatch(/^\s*name:\s*github-pages\s*$/m);
    expect(workflow).toContain("${{ steps.deployment.outputs.page_url }}");
    expect(workflow).toContain("actions/deploy-pages@v4");
  });
});
