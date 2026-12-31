// Runs a check of a page's markdown on a page at `/a`, whose markdown version is `/a.md`.
import type { Finding } from '../../src/own/check.ts';
import { judgePage, SITE, type Canned } from './context.ts';

export const PAGE = `${SITE}a`;

export const md = (body: string, headers: Record<string, string> = {}): Canned => ({
  body, type: 'text/markdown', headers,
});

export const judgeCopy = (
  id: string, markdown: string, files: Record<string, Canned> = {}, url = PAGE,
): Promise<Finding> => judgePage(id, '<h1>a</h1>', {}, { url, files: { '/a.md': md(markdown), ...files } });
