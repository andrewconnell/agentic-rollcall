// A site that answers 200 with the same HTML page for every address, as a single-page app or a soft 404 does.
import { context, SITE, type Answer } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const SHELL: Answer = {
  body: '<!doctype html><html><head><title>The application</title></head><body><div id="root"></div></body></html>',
  type: 'text/html; charset=utf-8',
};

export function judgeShell(id: string, paths: string[]) {
  const check = CHECKS.get(id);
  if (check?.judges !== 'site') throw new Error(`no site check ${id}`);
  return check.run(context(Object.fromEntries([SITE, ...paths].map((path) => [path, SHELL]))).ctx);
}
