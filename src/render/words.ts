// What every renderer needs to name a scanner and to count. None of it is
// escaped.
import type { ScannerId } from '../types.ts';

export const SCANNERS: Record<ScannerId, { name: string; site: string }> = {
  isitagentready: { name: 'IsItAgentReady', site: 'https://isitagentready.com/' },
  isagentready: { name: 'IsAgentReady', site: 'https://isagentready.com/' },
  afdocs: { name: 'afdocs', site: 'https://afdocs.dev/' },
  rollcall: { name: 'Rollcall', site: 'https://github.com/andrewconnell/agentic-rollcall' },
};

export function count(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? '' : 's'}`;
}
