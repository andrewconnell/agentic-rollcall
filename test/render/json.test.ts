import { describe, expect, it } from 'vitest';
import { renderJson } from '../../src/render/json.ts';
import { recorded } from './report-fixture.ts';
import type { Report } from '../../src/types.ts';

describe('renderJson', () => {
  it('writes the whole report, indented, with a trailing newline', () => {
    const report = recorded<Report>('report.json');
    const json = renderJson(report);

    expect(JSON.parse(json)).toEqual(report);
    expect(json).toContain('\n  "schemaVersion": 1,');
    expect(json.endsWith('}\n')).toBe(true);
  });
});
