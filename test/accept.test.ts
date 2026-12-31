import { describe, expect, it } from 'vitest';
import {
  applyAcceptList, parseAcceptFile, problemMessages, type AcceptEntry, type ProblemMessages,
} from '../src/accept.ts';
import { parseCatalog } from '../src/catalog.ts';
import { consolidate, type OwnRun } from '../src/consolidate.ts';
import type { Catalog, CheckResult, Report, ScannerRun, Status } from '../src/types.ts';
import { availableRun, catalogRule, checkResult, JOBS, SOURCES } from './stubs.ts';

const CATALOG: Catalog = {
  version: 1,
  categories: ['access'],
  jobs: JOBS,
  sources: SOURCES,
  rules: ['rule-a', 'rule-b', 'rule-c'].map((id) => ({
    id, title: id, description: id, category: 'access', job: 'job', severity: 'low', scope: 'site',
    references: [], profiles: ['base'], reach: 'local', judges: 'site',
    checks: id === 'rule-c' ? { afdocs: [] } : { isagentready: ['one'], afdocs: ['two'] },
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
      { rule: 'rule-b', reason: 'Set elsewhere.', pin: { isagentready: ['No header found.'] } },
    ]);
  });

  it('does not take the check of an add-on for one of a scanner', () => {
    const mapped = parseCatalog({
      ...CATALOG, rules: [catalogRule('rule-a', 'access', 'site', { ahrefs: ['some issue'] })],
    });
    const pinned = (scanner: string) => () =>
      parseAcceptFile(PATH, `accept: [{ rule: rule-a, reason: x, pin: { ${scanner}: x } }]`, mapped);
    expect(pinned('ahrefs')).toThrow("unknown scanner 'ahrefs' under 'pin'");
    expect(pinned('afdocs')).toThrow("no check of 'afdocs' is mapped to rule 'rule-a'");
  });

  it('takes one message or a list of them for each scanner', () => {
    expect(read([
      'accept:',
      '  - rule: rule-a',
      '    reason: On purpose.',
      '    pin:',
      '      isagentready: One.',
      '      afdocs:',
      '        - Two.',
      '        - "Three."',
    ].join('\n'))[0]!.pin).toEqual({ isagentready: ['One.'], afdocs: ['Two.', 'Three.'] });
  });

  // what the README tells a caller to do with a message in report.json
  it.each([
    "The site doesn't answer: `Accept: text/markdown` is ignored.",
    'No lang="en" on <html> # nor a \\ path',
    'Two\nlines\tand a tab – ☑️',
  ])('reads back a message copied with its JSON quotes: %j', (text) => {
    const quoted = JSON.stringify(text);

    expect(read(entry('rule: rule-a', 'reason: x', 'pin:', `  afdocs: ${quoted}`))[0]!.pin)
      .toEqual({ afdocs: [text] });
    expect(read(entry('rule: rule-a', 'reason: x', 'pin:', '  afdocs:', `    - ${quoted}`))[0]!.pin)
      .toEqual({ afdocs: [text] });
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
    ['has an empty list in a pin', entry('rule: rule-a', 'reason: x', 'pin: { afdocs: [] }'), "the pin for 'afdocs' must be a message or a list of messages"],
    ['has a blank message in a list', entry('rule: rule-a', 'reason: x', "pin: { afdocs: [x, ' '] }"), "the pin for 'afdocs' must be a message or a list of messages"],
    ['has a list item that is not text', entry('rule: rule-a', 'reason: x', 'pin: { afdocs: [x, [y]] }'), "the pin for 'afdocs' must be a message or a list of messages"],
    ['pins a message twice, but for whitespace', entry('rule: rule-a', 'reason: x', "pin: { afdocs: [x y, ' x  y'] }"), "entry 1 (rule-a): the pin for 'afdocs' lists a message twice"],
    ['has an empty pin', entry('rule: rule-a', 'reason: x', 'pin: {}'), "entry 1 (rule-a): 'pin' must name at least one scanner"],
    ['pins a scanner with no check for the rule', entry('rule: rule-a', 'reason: x', 'pin: { isitagentready: x }'), "entry 1 (rule-a): no check of 'isitagentready' is mapped to rule 'rule-a'"],
    ['pins a scanner with an empty check list', entry('rule: rule-c', 'reason: x', 'pin: { afdocs: x }'), "entry 1 (rule-c): no check of 'afdocs' is mapped to rule 'rule-c'"],
    ['has an unknown key on an entry', second('rule: rule-b', 'reason: x', 'why: y'), "entry 2: unknown key 'why'"],
  ])('throws when the file %s', (_name, content, expected) => {
    const text = message(content);

    expect(text).toContain(`accept-file: ${PATH}`);
    expect(text).toContain(expected);
  });

  it.each([
    entry('rule: rule-a', 'reason: [SECRET-MARKER]'),
    entry('rule: rule-a', 'reason: ok', 'pin: SECRET-MARKER'),
    entry('rule: rule-a', 'reason: ok', 'pin: { afdocs: [[SECRET-MARKER]] }'),
    entry('rule: rule-a', 'reason: ok', 'pin: { afdocs: [SECRET-MARKER, SECRET-MARKER] }'),
    entry('rule: [SECRET-MARKER]', 'reason: ok'),
    entry('rule: rule-a', 'reason: ok', 'why: SECRET-MARKER'),
    'accept: SECRET-MARKER',
    'SECRET-MARKER',
  ])('quotes no value of the file: %j', (content) => {
    expect(message(content)).not.toContain('SECRET-MARKER');
  });

  it.each<[string, string, string]>([
    ['a nested map key', '{? [SECRET] : 1}', ': unknown key'],
    ['a file of another kind', 'SECRET_TOKEN=abc: def', ': unknown key'],
    ['a reason typed as the rule', entry('rule: The SECRET reason.', 'reason: ok'), ': entry 1: unknown rule'],
    ['a message used as a pin key', entry('rule: rule-a', 'reason: ok', 'pin: { "No SECRET found.": x }'),
      ": entry 1 (rule-a): unknown scanner under 'pin', use isitagentready, isagentready, afdocs, rollcall"],
    ['a long entry key', entry('rule: rule-a', 'reason: ok', `SECRET${'x'.repeat(60)}: 1`), ': entry 1: unknown key'],
  ])('quotes no key or id that is not short and plain: %s', (_name, content, expected) => {
    const text = message(content);

    expect(text).toBe(`accept-file: ${PATH}${expected}`);
    expect(text).not.toContain('SECRET');
  });

  it('gives the place of a syntax error and nothing of the file', () => {
    expect(() => read('accept: a\nSECRET-MARKER: b: c'))
      .toThrow(new Error(`accept-file: ${PATH} is not valid YAML (line 2, column 16)`));
  });
});

describe('applyAcceptList', () => {
  const catalog = parseCatalog({
    version: 1,
    categories: ['access'],
  jobs: JOBS,
  sources: SOURCES,
    rules: ['rule-a', 'rule-b'].map((id) => catalogRule(id, 'access', 'site', {
      isitagentready: [`${id}-i`], isagentready: [`${id}-g`], afdocs: [`${id}-d`],
    })),
  });
  const IDS = { isitagentready: 'i', isagentready: 'g', afdocs: 'd' } as const;
  type Answers = Partial<Record<keyof typeof IDS, [Status, string?]>>;

  // the report and the messages of some runs
  function scanned(...runs: ScannerRun[]): [Report, ProblemMessages] {
    const report = consolidate({
      catalog,
      runs,
      urls: ['https://x.test/'],
      tool: { name: 'agentic-rollcall', version: '0.0.0' },
      now: new Date('2026-12-29T00:00:00Z'),
    });
    return [report, problemMessages(catalog, runs)];
  }

  // the same, with the given answers to rule-a and rule-b
  function answered(a: Answers, b: Answers = {}): [Report, ProblemMessages] {
    const scanners = Object.keys(IDS) as Array<keyof typeof IDS>;
    return scanned(...scanners.map((scanner) => availableRun(scanner, ...([['rule-a', a], ['rule-b', b]] as const)
      .flatMap(([rule, answers]) => {
        const answer = answers[scanner];
        return answer === undefined
          ? []
          : [checkResult(scanner, `${rule}-${IDS[scanner]}`, answer[0], [], answer[1])];
      }))));
  }
  const plain = (rule = 'rule-a'): AcceptEntry => ({ rule, reason: 'On purpose.', pin: null });
  const pinned = (pin: AcceptEntry['pin']): AcceptEntry => ({ ...plain(), pin });
  const accepted = { reason: 'On purpose.' };
  const rowA = (found: Report) => found.rows.find((row) => row.ruleId === 'rule-a')!;

  it.each<Status>(['fail', 'warn'])('accepts a %s row and leaves its input unchanged', (status) => {
    const [input, messages] = answered({ afdocs: [status] }, { afdocs: ['pass'] });
    const before = structuredClone(input);

    const found = applyAcceptList(input, [plain()], messages);

    expect(rowA(found)).toEqual({ ...rowA(before), accepted: { ...accepted, messages: { afdocs: [`rule-a-d ${status}`] } } });
    expect(rowA(found).verdict).toBe(status);
    expect(before.tally).toEqual({
      pass: 1, warn: 0, fail: 0, skip: 0, applicable: 2, [status]: 1,
    });
    expect(found.tally).toEqual({ pass: 1, warn: 0, fail: 0, skip: 0, applicable: 1, accepted: 1 });
    expect(found.acceptList).toEqual({ unused: [], unmatchedPins: [] });
    expect(input).toEqual(before);
  });

  it('accepts no passing or skipped row, and lists both entries as unused', () => {
    const [input, messages] = answered({ afdocs: ['pass'] });

    const found = applyAcceptList(input, [plain('rule-b'), plain('rule-a')], messages);

    expect(found.rows).toEqual(input.rows);
    expect(found.tally).toEqual({ ...input.tally, accepted: 0 });
    expect(found.acceptList).toEqual({ unused: ['rule-b', 'rule-a'], unmatchedPins: [] });
  });

  it('gives empty lists and a count of 0 for an empty list', () => {
    const [input, messages] = answered({ afdocs: ['fail'] });

    expect(applyAcceptList(input, [], messages)).toEqual({
      ...input,
      tally: { ...input.tally, accepted: 0 },
      acceptList: { unused: [], unmatchedPins: [] },
    });
  });

  it('matches a pin whatever its whitespace', () => {
    const [input, messages] = answered({ afdocs: ['fail', 'No  header\n found.'] });

    const found = applyAcceptList(input, [pinned({ afdocs: [' No header found.\n'] })], messages);

    expect(rowA(found).accepted).toMatchObject(accepted);
    expect(found.acceptList!.unmatchedPins).toEqual([]);
  });

  it('keeps a row whose message no longer matches its pin', () => {
    const [input, messages] = answered({ afdocs: ['fail', 'New cause.'] });

    const found = applyAcceptList(input, [pinned({ afdocs: ['Old cause.'] })], messages);

    expect(rowA(found)).toEqual(rowA(input));
    expect(found.tally).toEqual({ ...input.tally, accepted: 0 });
    expect(found.tally.fail).toBe(1);
    expect(found.acceptList).toEqual({
      unused: [],
      unmatchedPins: [{ rule: 'rule-a', scanner: 'afdocs', pinned: ['Old cause.'], current: 'New cause.' }],
    });
  });

  it('keeps a row that fails in a scanner its pin does not name', () => {
    const [input, messages] = answered({ isitagentready: ['fail', 'Nothing there.'] });

    const found = applyAcceptList(input, [pinned({ isagentready: ['Nothing there.'] })], messages);

    expect(rowA(found).accepted).toBeUndefined();
    expect(found.acceptList!.unmatchedPins).toEqual([
      { rule: 'rule-a', scanner: 'isitagentready', pinned: [], current: 'Nothing there.' },
    ]);
  });

  it('needs every failing or warning scanner in the pin', () => {
    const [input, messages] = answered({ isagentready: ['fail', 'One.'], afdocs: ['warn', 'Two.'] });

    const both = applyAcceptList(input, [pinned({ isagentready: ['One.'], afdocs: ['Two.'] })], messages);
    const one = applyAcceptList(input, [pinned({ isagentready: ['One.'] })], messages);

    expect(rowA(both).accepted).toMatchObject(accepted);
    expect(rowA(one).accepted).toBeUndefined();
    expect(one.acceptList!.unmatchedPins).toEqual([
      { rule: 'rule-a', scanner: 'afdocs', pinned: [], current: 'Two.' },
    ]);
  });

  it('lists broken pins in the order of the entries, then of the scanners', () => {
    const answers: Answers = { afdocs: ['fail', 'd'], isitagentready: ['fail', 'i'] };
    const [input, messages] = answered(answers, answers);

    const found = applyAcceptList(input, ['rule-b', 'rule-a'].map(
      (rule) => ({ rule, reason: 'r', pin: { afdocs: ['x'], isitagentready: ['y'] } }),
    ), messages);

    expect(found.acceptList!.unmatchedPins.map(({ rule, scanner }) => `${rule} ${scanner}`)).toEqual([
      'rule-b isitagentready', 'rule-b afdocs', 'rule-a isitagentready', 'rule-a afdocs',
    ]);
  });

  it.each<[string, Answers]>([
    ['passes', { isagentready: ['pass'], afdocs: ['fail', 'Two.'] }],
    ['is absent', { afdocs: ['fail', 'Two.'] }],
    ['is an error', { isagentready: ['error'], afdocs: ['fail', 'Two.'] }],
    ['is a skip', { isagentready: ['skip'], afdocs: ['fail', 'Two.'] }],
  ])('ignores a pinned scanner whose cell %s', (_name, answers) => {
    const [input, messages] = answered(answers);

    const found = applyAcceptList(input, [pinned({ isagentready: ['One.'], afdocs: ['Two.'] })], messages);

    expect(rowA(found).accepted).toMatchObject(accepted);
    expect(found.acceptList!.unmatchedPins).toEqual([]);
  });

  it('never touches an unmapped row, even one with the id of a rule', () => {
    const [input, messages] = answered({ afdocs: ['fail'] });
    const unmapped = [{ ...rowA(input) }];

    const found = applyAcceptList({ ...input, rows: [], unmapped }, [plain()], messages);

    expect(found.unmapped).toEqual(unmapped);
    expect(found.unmapped[0]!.accepted).toBeUndefined();
    expect(found.tally.accepted).toBe(0);
  });

  it('counts no failure once every failing row is accepted', () => {
    const [input, messages] = answered({ afdocs: ['fail'] }, { afdocs: ['fail'] });

    const found = applyAcceptList(input, [plain('rule-a'), plain('rule-b')], messages);

    expect(found.tally).toEqual({ pass: 0, warn: 0, fail: 0, skip: 0, applicable: 0, accepted: 2 });
  });

  // one scanner that answers rule-a with several messages
  const several = (...messages: string[]): CheckResult => (
    { ...checkResult('isitagentready', 'rule-a-i', 'fail', [], messages[0]), messages }
  );

  it('needs every message of a scanner in the pin, and gives each one that is not', () => {
    const [input, messages] = scanned(availableRun('isitagentready', several('One.', 'Two.', 'Three.')));

    const one = applyAcceptList(input, [pinned({ isitagentready: ['One.'] })], messages);
    const all = applyAcceptList(input, [pinned({ isitagentready: ['Three.', 'One.', 'Two.'] })], messages);

    expect(rowA(one)).toEqual(rowA(input));
    expect(one.tally).toMatchObject({ fail: 1, accepted: 0 });
    expect(one.acceptList!.unmatchedPins).toEqual(['Two.', 'Three.'].map(
      (current) => ({ rule: 'rule-a', scanner: 'isitagentready', pinned: ['One.'], current }),
    ));
    expect(rowA(all).accepted).toEqual({ ...accepted, messages: { isitagentready: ['One.', 'Two.', 'Three.'] } });
    expect(all.tally).toMatchObject({ fail: 0, accepted: 1 });
  });

  it('still accepts a row when a pinned message no longer occurs', () => {
    const [input, messages] = scanned(availableRun('isitagentready', several('One.')));

    const found = applyAcceptList(input, [pinned({ isitagentready: ['One.', 'Gone.'] })], messages);

    expect(rowA(found).accepted).toMatchObject(accepted);
    expect(found.acceptList!.unmatchedPins).toEqual([]);
  });

  it('keeps every message of an accepted row without a pin', () => {
    const [input, messages] = scanned(availableRun('isitagentready', several('One.', 'Two.')));

    expect(rowA(applyAcceptList(input, [plain()], messages)).accepted)
      .toEqual({ ...accepted, messages: { isitagentready: ['One.', 'Two.'] } });
  });

  it('covers two checks of one scanner that fail and warn with different messages', () => {
    const two = parseCatalog({
      version: 1,
      categories: ['access'],
  jobs: JOBS,
  sources: SOURCES,
      rules: [catalogRule('rule-a', 'access', 'site', { afdocs: ['x', 'y', 'z'] })],
    });
    const runs = [availableRun(
      'afdocs',
      checkResult('afdocs', 'x', 'warn', [], 'A warning.'),
      checkResult('afdocs', 'y', 'fail', [], 'A failure.'),
      checkResult('afdocs', 'z', 'pass', [], 'All good.'),
    )];
    const input = consolidate({
      catalog: two, runs, urls: ['https://x.test/'], tool: { name: 't', version: '0' }, now: new Date(0),
    });
    const messages = problemMessages(two, runs);

    const one = applyAcceptList(input, [pinned({ afdocs: ['A failure.'] })], messages);
    const both = applyAcceptList(input, [pinned({ afdocs: ['A failure.', 'A warning.'] })], messages);

    expect(one.acceptList!.unmatchedPins).toEqual([
      { rule: 'rule-a', scanner: 'afdocs', pinned: ['A failure.'], current: 'A warning.' },
    ]);
    expect(both.tally).toMatchObject({ fail: 0, accepted: 1 });
  });

  it('gathers each message once, whatever its whitespace, and none of an unavailable scanner', () => {
    const [, messages] = scanned(
      availableRun('isitagentready', several('One  message.', 'Other.', ' One message.')),
      { scanner: 'afdocs', available: false, reason: 'down' },
    );

    expect(messages).toEqual(new Map([['rule-a', { isitagentready: ['One  message.', 'Other.'] }]]));
  });

  it('gathers nothing from an unmapped check', () => {
    expect(problemMessages(catalog, [availableRun('afdocs', checkResult('afdocs', 'new', 'fail'))]))
      .toEqual(new Map());
  });
});

describe('the accept list and the own scanner', () => {
  const own: OwnRun = {
    run: ['rule-a', 'rule-c'], profiles: 'all', leftOut: 0, pages: 1,
    excluded: [{ rule: 'rule-b', reason: 'x' }], notChecked: [], unusedExclusions: [],
  };
  function scanned(...messages: string[]): [Report, ProblemMessages] {
    const pages = messages.map((_, index) => ({ url: `https://x.test/${index}`, status: 'fail' as const }));
    const check = { ...checkResult('rollcall', 'rule-c', 'fail', pages, messages[0]), messages };
    const runs = [availableRun('rollcall', check)];
    const report = consolidate({
      catalog: CATALOG, runs, urls: ['https://x.test/'], tool: { name: 't', version: '0' }, now: new Date(0), own,
    });
    return [report, problemMessages(CATALOG, runs)];
  }

  // rule-c maps no check of any other scanner
  const entries = read('accept: [{ rule: rule-c, reason: x, pin: { rollcall: No header. } }]');

  it('takes a pin of the own scanner for any rule', () => {
    expect(entries).toEqual([{ rule: 'rule-c', reason: 'x', pin: { rollcall: ['No header.'] } }]);
  });

  it('accepts the rule while its pin matches', () => {
    const found = applyAcceptList(...withEntries(scanned('No  header.')));
    expect(found.rows.find(({ ruleId }) => ruleId === 'rule-c')!.accepted)
      .toEqual({ reason: 'x', messages: { rollcall: ['No  header.'] } });
    expect(found.tally).toMatchObject({ fail: 0, accepted: 1 });
  });

  it('counts the rule again when its pin breaks', () => {
    const found = applyAcceptList(...withEntries(scanned('Two headers.')));
    expect(found.tally).toMatchObject({ fail: 1, accepted: 0 });
    expect(found.acceptList!.unmatchedPins).toEqual([
      { rule: 'rule-c', scanner: 'rollcall', pinned: ['No header.'], current: 'Two headers.' },
    ]);
  });

  it('counts the rule again when a second page fails with another message', () => {
    const found = applyAcceptList(...withEntries(scanned('No header.', 'Two headers.')));
    expect(found.tally).toMatchObject({ fail: 1, accepted: 0 });
    expect(found.acceptList!.unmatchedPins).toMatchObject([{ rule: 'rule-c', current: 'Two headers.' }]);
  });

  it('lists an entry as unused when the run left its rule out', () => {
    const [report, messages] = scanned('No header.');
    expect(applyAcceptList(report, [{ rule: 'rule-b', reason: 'x', pin: null }], messages).acceptList)
      .toEqual({ unused: ['rule-b'], unmatchedPins: [] });
  });

  function withEntries([report, messages]: [Report, ProblemMessages]): Parameters<typeof applyAcceptList> {
    return [report, entries, messages];
  }
});
