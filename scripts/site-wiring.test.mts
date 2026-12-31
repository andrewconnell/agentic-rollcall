import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { load as yamlLoad } from 'js-yaml';
import { parseAcceptFile } from '../src/accept.ts';
import { loadCatalog } from '../src/catalog.ts';

// The project site (site/) is wired into the repo in several files, and
// each can drift without any error: a release cut by a site change, a
// quoted file that no longer runs the facts test, a key in the tree.

const REPO_ROOT = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(REPO_ROOT, file), 'utf8');
const workflow = <T,>(name: string) => yamlLoad(read(`.github/workflows/${name}`)) as T;

test('a change under site/ cuts no release', () => {
  const config = JSON.parse(read('release-please-config.json')) as {
    packages: Record<string, { 'exclude-paths': string[] }>;
  };
  assert.ok(config.packages['.']!['exclude-paths'].includes('site'));
});

test('Dependabot updates the packages of the site', () => {
  const { updates } = yamlLoad(read('.github/dependabot.yml')) as {
    updates: Array<{ 'package-ecosystem': string; directory?: string }>;
  };
  assert.ok(updates.some((entry) => entry['package-ecosystem'] === 'npm' && entry.directory === '/site'));
});

test('test-site.yml runs when the site or a file it quotes changes', () => {
  const { on } = workflow<{ on: Record<'pull_request' | 'push', { paths: string[] }> }>('test-site.yml');
  // site/test/facts.test.ts reads every file below
  const quoted = ['site/**', 'package.json', 'README.md', 'action.yml', 'examples/**', '.github/workflows/test-site.yml'];
  assert.deepEqual([...on.pull_request.paths].sort(), [...quoted].sort());
  assert.deepEqual(on.push.paths, on.pull_request.paths);
});

test('no analytics id is in the site content', () => {
  assert.doesNotMatch(read('site/content/site.yml'), /ahrefsKey|data-key|InstrumentationKey|\bG-[A-Z0-9]{6,}/);
});

type Step = { id?: string; run?: string; uses?: string; if?: string; env?: Record<string, string>; with?: Record<string, unknown> };
type Job = { if?: string; uses?: string; needs?: string; 'timeout-minutes'?: number; steps: Step[] };
type Workflow = { permissions: Record<string, string>; jobs: Record<string, Job> };

test('only the build in this repo, not in a fork, carries analytics', () => {
  const pages = workflow<Workflow>('site-pages.yml');
  const build = pages.jobs.build!.steps.find((step) => step.env?.SITE_ANALYTICS)!;
  assert.equal(
    build.env!.SITE_ANALYTICS,
    "${{ github.repository == 'andrewconnell/agentic-rollcall' && 'on' || 'off' }}",
  );
  for (const name of [
    'AHREFS_ANALYTICS_ID',
    'AZURE_APPINSIGHTS_CONNECTION_STRING',
    'CLOUDFLARE_WEB_ANALYTICS_TOKEN',
    'GOOGLE_ANALYTICS_ID',
    'MICROSOFT_CLARITY_ID',
  ]) {
    assert.equal(build.env![name], `\${{ vars.${name} }}`);
  }
});

// the upload drops every dot folder without it, and says nothing
test('the Pages upload keeps /.well-known/', () => {
  const pages = workflow<Workflow>('site-pages.yml');
  const upload = pages.jobs.build!.steps.find((step) => step.uses?.startsWith('actions/upload-pages-artifact@'))!;
  assert.equal(upload.with!['include-hidden-files'], true);
});

test('the live site is scanned after each deploy', () => {
  const pages = workflow<Workflow>('site-pages.yml');
  assert.equal(pages.jobs['agent-checks']!.uses, './.github/workflows/site-agent-checks.yml');
  assert.equal(pages.jobs['agent-checks']!.needs, 'deploy');
});

test('the scan of the live site reports findings and never gates', () => {
  const checks = workflow<Workflow>('site-agent-checks.yml');
  const { scan } = checks.jobs;
  const action = scan!.steps.find((step) => step.uses === './')!;
  assert.ok(!('fail-on' in action.with!));
  // afdocs alone is given 45 minutes
  assert.equal(scan!['timeout-minutes'], 60);
  assert.equal(scan!.steps.at(-1)!.if, 'always()');
  assert.deepEqual(checks.permissions, { contents: 'read' });
});

test('a site that does not answer is not scanned', () => {
  const { scan } = workflow<Workflow>('site-agent-checks.yml').jobs;
  const wait = scan!.steps.findIndex((step) => step.id === 'site');
  const action = scan!.steps.findIndex((step) => step.uses === './');
  assert.ok(wait >= 0 && wait < action);
  assert.equal(scan!.steps[action]!.if, "steps.site.outputs.up == 'true'");

  // port 9 on loopback refuses the connection, so curl fails at once
  const script = scan!.steps[wait]!.run!.replace(/--retry \d+/, '--retry 0');
  const dir = mkdtempSync(join(tmpdir(), 'site-wait-'));
  const output = join(dir, 'output');
  writeFileSync(output, '');
  const stdout = execFileSync('bash', ['-eo', 'pipefail', '-c', script], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, URL: 'https://127.0.0.1:9/', GITHUB_OUTPUT: output },
  });
  assert.match(stdout, /^::warning::/m);
  assert.doesNotMatch(readFileSync(output, 'utf8'), /up=true/);
});

const ACCEPT_LIST = '.github/agentic-rollcall-accept.yml';

// a rule that was only put off stays red, so it never belongs here
test('the accept list of the site holds only the rules that cannot apply to it', () => {
  const entries = parseAcceptFile(ACCEPT_LIST, read(ACCEPT_LIST), loadCatalog());
  assert.deepEqual(entries.map((entry) => entry.rule).sort(), [
    'a2a-agent-card',
    'agent-search',
    'api-catalog',
    'auth-md',
    'mcp-server-card',
    'oauth-protected-resource',
    'oauth-server-metadata',
    'personal-agent-protocol',
    'sdk-or-cli',
    'webmcp-tools',
  ]);
});

// the workflow can scan another URL by hand, and the list is not about that site
test('the accept list is used only for a scan of this site', () => {
  const { scan } = workflow<Workflow>('site-agent-checks.yml').jobs;
  const action = scan!.steps.find((step) => step.uses === './')!;
  assert.equal(
    action.with!['accept-file'],
    `\${{ env.URL == 'https://agentic-rollcall.andrewconnell.com/' && '${ACCEPT_LIST}' || '' }}`,
  );
});

test('a fork neither scans nor monitors the original site', () => {
  const only = "github.repository == 'andrewconnell/agentic-rollcall'";
  assert.equal(workflow<Workflow>('site-agent-checks.yml').jobs.scan!.if, only);
  assert.equal(workflow<Workflow>('site-monitor.yml').jobs.check!.if, only);
});
