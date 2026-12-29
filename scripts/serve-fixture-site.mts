// Serves test/fixtures/site on localhost, for the CI job that runs the
// action against it. The fixtures name port 8787.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../test/fixtures/site');
const PORT = 8787;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

if (import.meta.main) {
  createServer(async (request, response) => {
    // resolved against a root, so `..` cannot leave the site
    const path = resolve('/', new URL(request.url ?? '/', 'http://localhost').pathname.slice(1));
    const file = join(ROOT, path === '/' ? 'index.html' : path);
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('not found\n');
    }
  }).listen(PORT, () => console.log(`serving ${ROOT} on http://localhost:${PORT}/`));
}
