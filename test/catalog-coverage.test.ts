import { expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog.ts';
import { catalogDrift } from '../src/consolidate.ts';
import { recordedRuns } from './render/report-fixture.ts';

it('maps every check the recorded scans returned, and no other', async () => {
  const { runs } = await recordedRuns();

  expect(runs.every((run) => run.available)).toBe(true);
  expect(catalogDrift(loadCatalog(), runs)).toEqual({ unmapped: [], stale: [] });
});
