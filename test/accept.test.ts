import { describe, expect, it } from 'vitest';
import { parseAcceptFile } from '../src/accept.ts';
import type { Catalog } from '../src/types.ts';

const CATALOG: Catalog = {
  version: 1,
  categories: ['access'],
  rules: ['rule-a', 'rule-b', 'rule-c'].map((id) => ({
    id, title: id, description: id, category: 'access', severity: 'low', scope: 'site',
    references: [], checks: {},
  })),
};
const PATH = 'some/accept.yml';
const read = (content: string) => parseAcceptFile(PATH, content, CATALOG);

function message(content: string): string {
  try {
    read(content);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error(`accepted ${content}`);
}

describe('parseAcceptFile', () => {
  it('gives each entry, with its pin or null', () => {
    expect(read([
      'accept:',
      '  - rule: rule-a',
      '    reason: On purpose.',
      '  - rule: rule-b',
      '    reason: Set elsewhere.',
      '    pin:',
      '      isagentready: "No header found."',
    ].join('\n'))).toEqual([
      { rule: 'rule-a', reason: 'On purpose.', pin: null },
      { rule: 'rule-b', reason: 'Set elsewhere.', pin: { isagentready: 'No header found.' } },
    ]);
  });

  it.each(['accept: []', '', '# nothing yet\n'])('gives no entries for %j', (content) => {
    expect(read(content)).toEqual([]);
  });

  const entry = (...lines: string[]) => `accept:\n  - ${lines.join('\n    ')}`;
  const second = (...lines: string[]) =>
    `accept:\n  - { rule: rule-a, reason: ok }\n  - ${lines.join('\n    ')}`;

  it.each([
    ['is not a mapping', 'just text', 'is not a mapping with an accept list'],
    ['is a list', '- rule: rule-a', 'is not a mapping with an accept list'],
    ['has no accept key', '{}', 'is not a mapping with an accept list'],
    ['has accept that is not a list', 'accept: rule-a', 'is not a mapping with an accept list'],
    ['has accept with no value', 'accept:', 'is not a mapping with an accept list'],
    ['has an unknown top-level key', 'acept: []', "unknown key 'acept'"],
    ['has an entry that is not a mapping', second('rule-b'), 'entry 2 is not a mapping'],
    ['has no rule', second('reason: x'), "entry 2: 'rule' must be a rule id"],
    ['has a rule that is not text', entry('rule: 1', 'reason: x'), "entry 1: 'rule' must be a rule id"],
    ['names an unknown rule', entry('rule: no-such-rule', 'reason: x'), "entry 1: unknown rule 'no-such-rule'"],
    ['lists a rule twice', second('rule: rule-a', 'reason: x'), "entry 2: rule 'rule-a' is listed twice"],
    ['has no reason', second('rule: rule-b'), "entry 2 (rule-b): 'reason'"],
    ['has an empty reason', entry('rule: rule-a', "reason: ''"), "entry 1 (rule-a): 'reason'"],
    ['has a blank reason', entry('rule: rule-a', "reason: '  '"), "entry 1 (rule-a): 'reason'"],
    ['has a reason that is not text', entry('rule: rule-a', 'reason: 5'), "entry 1 (rule-a): 'reason'"],
    ['has a pin that is not a mapping', entry('rule: rule-a', 'reason: x', 'pin: text'), "entry 1 (rule-a): 'pin'"],
    ['has a pin with no value', entry('rule: rule-a', 'reason: x', 'pin:'), "entry 1 (rule-a): 'pin'"],
    ['pins an unknown scanner', entry('rule: rule-a', 'reason: x', 'pin: { nope: x }'), "unknown scanner 'nope'"],
    ['has an empty pin message', entry('rule: rule-a', 'reason: x', "pin: { afdocs: '' }"), "pin for 'afdocs'"],
    ['has a blank pin message', entry('rule: rule-a', 'reason: x', "pin: { afdocs: ' ' }"), "pin for 'afdocs'"],
    ['has a pin message that is not text', entry('rule: rule-a', 'reason: x', 'pin: { afdocs: 1 }'), "pin for 'afdocs'"],
    ['has an unknown key on an entry', second('rule: rule-b', 'reason: x', 'why: y'), "entry 2: unknown key 'why'"],
  ])('throws when the file %s', (_name, content, expected) => {
    const text = message(content);

    expect(text).toContain(`accept-file: ${PATH}`);
    expect(text).toContain(expected);
  });

  it.each([
    entry('rule: rule-a', 'reason: [SECRET-MARKER]'),
    entry('rule: rule-a', 'reason: ok', 'pin: SECRET-MARKER'),
    entry('rule: rule-a', 'reason: ok', 'pin: { afdocs: [SECRET-MARKER] }'),
    entry('rule: [SECRET-MARKER]', 'reason: ok'),
    entry('rule: rule-a', 'reason: ok', 'why: SECRET-MARKER'),
    'accept: SECRET-MARKER',
    'SECRET-MARKER',
  ])('quotes no value of the file: %j', (content) => {
    expect(message(content)).not.toContain('SECRET-MARKER');
  });

  it('gives the place of a syntax error and nothing of the file', () => {
    expect(() => read('accept: a\nSECRET-MARKER: b: c'))
      .toThrow(new Error(`accept-file: ${PATH} is not valid YAML (line 2, column 16)`));
  });
});
