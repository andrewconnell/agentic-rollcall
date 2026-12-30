// What the adapters share: narrowing what a scanner returns, and ranking
// page statuses.
import type { Status } from '../types.ts';

// worst last; neither skip nor error is a verdict
export const RANK: Record<Status, number> = { skip: 0, error: 1, pass: 2, warn: 3, fail: 4 };

/** Whether a status is one a site owner has to act on. */
export function isProblem(status: Status): status is 'fail' | 'warn' {
  return status === 'fail' || status === 'warn';
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** An ISO time to the minute, for a person to read. */
export function minute(iso: string): string {
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

export function points(value: unknown): string {
  return typeof value === 'number' ? String(value) : '–';
}
