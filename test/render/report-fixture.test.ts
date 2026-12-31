import { describe, expect, it, vi } from 'vitest';
import { applyAcceptList, problemMessages } from '../../src/accept.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { renderHtml } from '../../src/render/html.ts';
import { fixPrompts, renderFixPrompts } from '../../src/render/prompts.ts';
import { renderScorecard } from '../../src/render/scorecard.ts';
import { buildReport, FIXES, ownReport, recorded, recordedRuns } from './report-fixture.ts';
import type { Report } from '../../src/types.ts';

// The recorded afdocs report is trimmed, so scoring it again would lose the
// per-page results. The score recorded from the whole report stands in.
vi.mock('afdocs', async (original) => ({
  ...(await original<typeof import('afdocs')>()),
  computeScore: () => recorded<{ score: unknown }>('afdocs/report.json').score,
}));

// the scorecard's own tags are the only ones it may hold
const STRAY_TAG = /<(?!br>|\/?(?:details|summary|b)>)[a-z/!]/i;
const FULL_REPORT = 'Full report: [report.html](report.html)';

describe('the recorded report', () => {
  // `raw` is stored as {} in report.json: the scanners' whole answers are
  // already in their own fixtures and would swamp this one.
  it('is what the three recorded scans consolidate to', async () => {
    const { report } = await buildReport();

    expect(report.scanners.every((scanner) => scanner.available)).toBe(true);
    await expect(`${JSON.stringify({ ...report, raw: {} }, null, 2)}\n`)
      .toMatchFileSnapshot('../fixtures/report.json');
  });

  it('renders the scorecard', async () => {
    const { detail } = await buildReport();
    const scorecard = renderScorecard(recorded<Report>('report.json'), {
      detail,
      failingPagesCap: 5,
      catalog: loadCatalog(),
      fullReport: FULL_REPORT,
    });

    expect(scorecard).not.toMatch(STRAY_TAG);
    await expect(scorecard).toMatchFileSnapshot('./__snapshots__/scorecard.md');
  });

  it('renders the HTML report', async () => {
    const { detail } = await buildReport();
    const report = recorded<Report>('report.json');
    const prompts = fixPrompts(report, { catalog: loadCatalog(), fixes: FIXES });
    const html = renderHtml(report, { detail, catalog: loadCatalog(), font: '', prompts });

    await expect(html).toMatchFileSnapshot('./__snapshots__/report.html');
  });

  it.each<[string, () => Report]>([
    ['fix-prompts.md', () => recorded<Report>('report.json')],
    ['fix-prompts-own.md', () => ownReport],
  ])('renders %s', async (name, reportOf) => {
    const report = reportOf();
    const file = renderFixPrompts(report, fixPrompts(report, { catalog: loadCatalog(), fixes: FIXES }));

    await expect(file).toMatchFileSnapshot(`./__snapshots__/${name}`);
  });

  it('renders the scorecard with an accepted rule', async () => {
    const { detail, runs } = await recordedRuns();
    const catalog = loadCatalog();
    const { rules } = catalog;
    const ruleOf = (checkId: string) => rules.find((rule) => Object.values(rule.checks).flat().includes(checkId))!.id;
    const report = applyAcceptList(recorded<Report>('report.json'), [
      { rule: ruleOf('ia.ai-crawler-directives'), reason: 'Amazonbot is shut out on purpose.', pin: null },
      { rule: ruleOf('ia.content-freshness'), reason: 'Dates are left out.', pin: { isagentready: ['An older message.'] } },
    ], problemMessages(catalog, runs));
    const scorecard = renderScorecard(report, {
      detail, failingPagesCap: 5, catalog, fullReport: FULL_REPORT,
    });

    expect(scorecard).not.toMatch(STRAY_TAG);
    await expect(scorecard).toMatchFileSnapshot('./__snapshots__/scorecard-accepted.md');
  });
});
