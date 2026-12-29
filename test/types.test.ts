import { describe, expect, it } from 'vitest';
import { SCANNER_IDS } from '../src/types.ts';

describe('SCANNER_IDS', () => {
  it('lists the three scanners in run order', () => {
    expect(SCANNER_IDS).toEqual(['isitagentready', 'isagentready', 'afdocs']);
  });
});
