import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

const SCANS = ['site-scan-scanners.yml', 'site-scan-rollcall.yml'];
const scanStep = (file: string) => workflow<Workflow>(file).jobs.scan!.steps.find((step) => step.uses === './')!;

test('the only schedule that scans the live site is monthly, in both modes at once', () => {
  const monthly = workflow<Workflow & { on: { schedule: Array<{ cron: string }> } }>('site-scan-monthly.yml');
  assert.equal(monthly.on.schedule.length, 1);
  assert.match(monthly.on.schedule[0]!.cron, /^\d+ \d+ \d+ \* \*$/);
  const jobs = Object.values(monthly.jobs);
  assert.deepEqual(jobs.map((job) => job.uses).sort(), SCANS.map((file) => `./.github/workflows/${file}`).sort());
  assert.ok(jobs.every((job) => job.needs === undefined));

  for (const file of SCANS) {
    const { on } = workflow<{ on: Record<string, unknown> }>(file);
    assert.deepEqual(Object.keys(on).sort(), ['workflow_call', 'workflow_dispatch'], file);
  }
});

test('the own scanner runs after a push deploys the site', () => {
  const { jobs } = workflow<Workflow>('site-pages.yml');
  assert.deepEqual(Object.keys(jobs), ['build', 'deploy', 'scan']);
  assert.equal(jobs.scan!.uses, './.github/workflows/site-scan-rollcall.yml');
  assert.equal(jobs.scan!.needs, 'deploy');
  assert.equal(jobs.scan!.if, "github.event_name == 'push'");
});

test('each scan of the live site runs its own mode', () => {
  assert.equal(scanStep('site-scan-scanners.yml').with!.scanners, 'isitagentready,isagentready,afdocs');
  assert.equal(scanStep('site-scan-rollcall.yml').with!.scanners, 'rollcall');
});

// the monthly run holds both, and an upload fails on a name that is taken.
// An artifact without a zip takes the name of its file.
test('the artifacts of the two scans have different names', () => {
  const names = SCANS.flatMap((file) => workflow<Workflow>(file).jobs.scan!.steps
    .filter((step) => step.uses?.startsWith('actions/upload-artifact@'))
    .map(({ with: input }) => (input!.archive === false ? input!.path : input!.name)));
  assert.equal(names.length, 4);
  assert.equal(new Set(names).size, 4);
});

for (const file of SCANS) test(`${file} reports findings and never gates`, () => {
  const checks = workflow<Workflow>(file);
  const { scan } = checks.jobs;
  assert.ok(!('fail-on' in scanStep(file).with!));
  assert.equal(scan!.steps.at(-1)!.if, 'always()');
  assert.deepEqual(checks.permissions, { contents: 'read' });
});

test('the scan with the three scanners outlasts afdocs, which is given 45 minutes', () => {
  assert.equal(workflow<Workflow>('site-scan-scanners.yml').jobs.scan!['timeout-minutes'], 60);
});

test('the issue about catalog drift is labeled as a bug', () => {
  const steps = workflow<Workflow>('catalog-canary.yml').jobs.report!.steps;
  assert.match(steps.map((step) => step.run ?? '').join('\n'), /gh issue create .*--label bug /);
});

for (const file of SCANS) test(`${file} does not scan a site that does not answer`, () => {
  const { scan } = workflow<Workflow>(file).jobs;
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
test('the accept list of the site holds only the rules that cannot apply or that the owner decided against', () => {
  const entries = parseAcceptFile(ACCEPT_LIST, read(ACCEPT_LIST), loadCatalog());
  assert.deepEqual(entries.map((entry) => entry.rule).sort(), [
    'a2a-agent-card',
    'agent-search',
    'ai-crawlers-allowed',
    'ai-txt',
    'api-catalog',
    'auth-md',
    'hsts',
    'mcp-server-card',
    'nlweb-ask',
    'oauth-protected-resource',
    'oauth-server-metadata',
    'personal-agent-protocol',
    'sdk-or-cli',
    'tdmrep',
    'webmcp-tools',
  ]);
});

// a scan by hand can name another URL, and the list is not about that site
for (const file of SCANS) test(`${file} uses the accept list only for a scan of this site`, () => {
  assert.equal(
    scanStep(file).with!['accept-file'],
    `\${{ env.URL == 'https://agentic-rollcall.andrewconnell.com/' && '${ACCEPT_LIST}' || '' }}`,
  );
});

test('a fork does not scan the original site', () => {
  const only = "github.repository == 'andrewconnell/agentic-rollcall'";
  for (const file of SCANS) assert.equal(workflow<Workflow>(file).jobs.scan!.if, only);
});

const SITE = 'https://agentic-rollcall.andrewconnell.com/';

// Runs the step that lists the pages, with a curl that prints `sitemap`.
function listPages(sitemap: string) {
  const dir = mkdtempSync(join(tmpdir(), 'site-scans-'));
  writeFileSync(join(dir, 'sitemap.xml'), sitemap);
  writeFileSync(join(dir, 'curl'), `#!/bin/sh\ncat '${dir}/sitemap.xml'\n`);
  chmodSync(join(dir, 'curl'), 0o755);
  const output = join(dir, 'output');
  writeFileSync(output, '');
  const { run } = workflow<Workflow>('site-scan-scanners.yml').jobs.scan!.steps.find((step) => step.id === 'pages')!;
  const { status } = spawnSync('bash', ['-eo', 'pipefail', '-c', run!], {
    cwd: dir,
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, URL: SITE, GITHUB_OUTPUT: output },
  });
  return { status, output: readFileSync(output, 'utf8'), config: () => yamlLoad(readFileSync(join(dir, 'afdocs-config.yml'), 'utf8')) };
}

test('afdocs gets every page in the sitemap', () => {
  const { status, output, config } = listPages(
    `<urlset><url><loc>${SITE}</loc></url><url><loc>${SITE}a/</loc><lastmod>2027-01-01</lastmod></url>\n<url><loc>${SITE}b/</loc></url></urlset>`,
  );
  assert.equal(status, 0);
  assert.equal(output, 'config=afdocs-config.yml\n');
  assert.deepEqual(config(), { url: SITE, pages: [SITE, `${SITE}a/`, `${SITE}b/`], options: { maxLinksToTest: 2000 } });
  assert.equal(scanStep('site-scan-scanners.yml').with!['afdocs-config'], '${{ steps.pages.outputs.config }}');
});

test('a sitemap without pages fails the job, so a sample never passes for the whole site', () => {
  const { status, output } = listPages('<html>not a sitemap</html>');
  assert.notEqual(status, 0);
  assert.equal(output, '');
});

test('a scan of another URL does not get the pages of this site', () => {
  const list = workflow<Workflow>('site-scan-scanners.yml').jobs.scan!.steps.find((step) => step.id === 'pages')!;
  assert.equal(list.if, `steps.site.outputs.up == 'true' && env.URL == '${SITE}'`);
});
