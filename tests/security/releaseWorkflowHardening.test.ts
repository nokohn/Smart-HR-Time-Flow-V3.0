import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW_DIR = path.resolve(process.cwd(), '.github/workflows');
const DEPLOY_WORKFLOW_PATH = path.join(WORKFLOW_DIR, 'firebase-hosting-deploy.yml');
const GATE_WORKFLOW_PATH = path.join(WORKFLOW_DIR, 'security-release-gate.yml');

function extractJobSection(yamlText: string, jobName: string): string {
  const jobHeader = new RegExp(`^  ${jobName}:\\s*$`, 'm');
  const startMatch = jobHeader.exec(yamlText);
  if (!startMatch) {
    return '';
  }
  const rest = yamlText.slice(startMatch.index);
  const nextJobMatch = /\n  [a-zA-Z0-9_-]+:\s*\n/.exec(rest.slice(startMatch[0].length));
  if (!nextJobMatch) {
    return rest;
  }
  return rest.slice(0, startMatch[0].length + nextJobMatch.index);
}

describe('V3.3 Release Workflow Hardening & CI Security Gate', () => {
  it('enforces manual workflow_dispatch only with no push or pull_request triggers on Firebase Hosting deploy', () => {
    const content = fs.readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
    expect(content).toContain('workflow_dispatch:');
    expect(content).not.toMatch(/^  push:/m);
    expect(content).not.toMatch(/^  pull_request:/m);
  });

  it('enforces least-privilege contents:read permissions and per-target concurrency control', () => {
    const content = fs.readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
    expect(content).toMatch(/^permissions:\n  contents: read/m);
    expect(content).toContain('group: firebase-hosting-${{ inputs.deployment_target }}');
    expect(content).toContain('cancel-in-progress: false');
  });

  it('requires explicit staging/production target selection and exact DEPLOY-PRODUCTION guard in release-preflight', () => {
    const content = fs.readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
    const preflight = extractJobSection(content, 'release-preflight');
    expect(preflight).toBeTruthy();
    expect(content).toContain('deployment_target:');
    expect(content).toContain('- staging');
    expect(content).toContain('- production');
    expect(preflight).toContain('DEPLOY-PRODUCTION');
    expect(preflight).toContain('Production deployment blocked');
    expect(preflight).toContain('Do not provide production confirmation for a Staging release');
  });

  it('runs verify-release-gate (TypeScript, rules lint, unit tests, strict emulator suite, build & asset hygiene) before any deploy', () => {
    const content = fs.readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
    const gate = extractJobSection(content, 'verify-release-gate');
    expect(gate).toBeTruthy();
    expect(gate).toContain('needs: release-preflight');
    expect(gate).toContain("node-version: '22'");
    expect(gate).toContain("java-version: '21'");
    expect(gate).toContain('bun install --frozen-lockfile');
    expect(gate).toContain('npm run lint');
    expect(gate).toContain('npm run lint:rules');
    expect(gate).toContain('npm test');
    expect(gate).toContain('npm run test:emulator:strict');
    expect(gate).toContain('npm run build');
    expect(gate).toContain('dist/assets/aistudio');
  });

  it('isolates Staging deploy to preview channel staging (7d expiry) and blocks direct live deployment', () => {
    const content = fs.readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
    const staging = extractJobSection(content, 'deploy-staging');
    expect(staging).toBeTruthy();
    expect(staging).toContain('needs: [release-preflight, verify-release-gate]');
    expect(staging).toContain("inputs.deployment_target == 'staging'");
    expect(staging).toContain('name: staging');
    expect(staging).toContain('channelId: staging');
    expect(staging).toContain('expires: 7d');
    expect(staging).not.toContain('channelId: live');
    expect(staging).toContain('bun install --frozen-lockfile');
    expect(staging).toContain("node-version: '22'");
  });

  it('restricts live Hosting channel exclusively to deploy-production with GitHub production Environment and typed guard', () => {
    const content = fs.readFileSync(DEPLOY_WORKFLOW_PATH, 'utf8');
    const prod = extractJobSection(content, 'deploy-production');
    expect(prod).toBeTruthy();
    expect(prod).toContain('needs: [release-preflight, verify-release-gate]');
    expect(prod).toContain(
      "inputs.deployment_target == 'production' && inputs.production_confirmation == 'DEPLOY-PRODUCTION'"
    );
    expect(prod).toContain('name: production');
    expect(prod).toContain('channelId: live');
    expect(prod).toContain('bun install --frozen-lockfile');
    expect(prod).toContain("node-version: '22'");

    // Ensure channelId: live appears ONLY once across the entire deploy workflow (inside deploy-production).
    const liveMatches = content.match(/channelId:\s*live/g) ?? [];
    expect(liveMatches).toHaveLength(1);
  });

  it('hardens security-release-gate.yml with least-privilege permissions and full Firestore + Storage rules linting', () => {
    const content = fs.readFileSync(GATE_WORKFLOW_PATH, 'utf8');
    expect(content).toContain('LHSE V3.3 Security Release Gate');
    expect(content).toMatch(/^permissions:\n  contents: read/m);
    expect(content).toContain('bun install --frozen-lockfile');
    expect(content).toContain('npm run lint:rules');
    expect(content).toContain('npm run test:emulator:strict');
  });
});
