// Reading the files an input names. `input` is that input's name, which
// starts every error.
import { readFileSync } from 'node:fs';
import { parse, YAMLParseError } from 'yaml';

export function readText(input: string, path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    throw new Error(`${input}: cannot read ${path}: ${code === 'ENOENT' ? 'no such file' : code}`);
  }
}

// The parser's messages and warnings quote the file, which may be the
// wrong one and hold a secret, so an error gives the position only.
export function parseYaml(input: string, path: string, content: string): unknown {
  try {
    return parse(content, { logLevel: 'error' });
  } catch (error) {
    const [at] = (error instanceof YAMLParseError && error.linePos) || [];
    const where = at === undefined ? '' : ` (line ${at.line}, column ${at.col})`;
    throw new Error(`${input}: ${path} is not valid YAML${where}`);
  }
}
