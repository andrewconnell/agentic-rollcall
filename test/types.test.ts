import { describe, expect, it } from 'vitest';
import { DEFAULT_SCANNERS, PROFILE_IDS, SCANNER_IDS } from '../src/types.ts';

describe('SCANNER_IDS', () => {
  it('lists the four scanners in run order', () => {
    expect(SCANNER_IDS).toEqual(['isitagentready', 'isagentready', 'afdocs', 'rollcall']);
  });

  it('runs the three by default, without the own scanner', () => {
    expect(DEFAULT_SCANNERS).toEqual(['isitagentready', 'isagentready', 'afdocs']);
  });
});

describe('PROFILE_IDS', () => {
  it('lists the profiles that a caller can pick', () => {
    expect(PROFILE_IDS).toEqual(['content', 'docs', 'ecommerce', 'app']);
  });
});
