import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toFixture } from './record-fixtures.mts';

const UUID = '12345678-1234-1234-1234-123456789abc';

function scrub(scanner: string, response: unknown): unknown {
  return JSON.parse(toFixture(scanner, response));
}

test('redacts cookies, body previews, request ids and UUIDs', () => {
  // `summary` is kept whole, whatever is in it
  const summary = {
    'Set-Cookie': ['a=1'],
    headers: { 'set-cookie': 'b=2' },
    text: 'HTTP/2 200\nSet-Cookie: c=3; Path=/\nvary: accept',
    bodyPreview: '<html>',
    'cf-ray': 'abc',
    id: UUID,
  };

  assert.deepEqual(scrub('afdocs', { report: { summary } }), {
    report: {
      summary: {
        'Set-Cookie': '(removed)',
        headers: { 'set-cookie': '(removed)' },
        text: 'HTTP/2 200\nSet-Cookie: (removed)\nvary: accept',
        bodyPreview: '(removed)',
        'cf-ray': '(removed)',
        id: '00000000-0000-0000-0000-000000000000',
      },
    },
  });
});

test('refuses a scanner that has no list of fields to keep', () => {
  assert.throws(() => toFixture('later', { a: 1 }), /no list of fields to keep for 'later'/);
});

test('keeps no instructions of an isitagentready result', () => {
  const prose = 'how to fix it';
  const removed = '(requirement text removed from fixture)';
  const page = {
    url: 'https://example.com', targetUrl: 'https://example.com/a',
    scannedAt: '2026-12-29T00:00:00Z', level: 4, levelName: 'Four',
  };
  const check = { status: 'fail', message: 'not found' };
  const requirement = {
    check: 'a', specUrls: ['https://example.com/spec'], skillUrl: 'https://isitagentready.com/a',
  };
  const response = {
    ...page,
    added_later: prose,
    checks: { group: { a: { ...check, details: { note: prose }, evidence: [prose] } } },
    nextLevel: {
      target: 5,
      name: 'Five',
      summary: prose,
      requirements: [
        { ...requirement, description: prose, shortPrompt: prose, prompt: prose, steps: [prose] },
      ],
    },
  };

  assert.deepEqual(scrub('isitagentready', response), {
    ...page,
    checks: { group: { a: check } },
    nextLevel: {
      target: 5,
      name: 'Five',
      requirements: [
        { ...requirement, description: removed, shortPrompt: removed, prompt: removed },
      ],
    },
  });
  assert.deepEqual(scrub('isitagentready', { ...page, nextLevel: null }), { ...page, nextLevel: null });
});

test('puts a placeholder for the name a site gives its server or agent', () => {
  const response = {
    levelName: 'shop',
    checks: {
      discovery: {
        mcpServerCard: {
          status: 'pass',
          message: 'Found shop-admin (v1.0) at /cards/shop-admin, not shop-admin-2',
          details: { name: 'shop-admin', serverInfo: { title: 'Shop (v1.0)', id: 7 } },
        },
        a2aAgentCard: { status: 'pass', message: 'none', details: { skills: [{ id: 'shop' }] } },
        other: { status: 'pass', message: 'Shop (v1.0) and shop answer', details: { name: 'kept' } },
        last: { status: 'pass', message: 'kept' },
      },
    },
  };

  assert.deepEqual(scrub('isitagentready', response), {
    levelName: 'shop',
    checks: {
      discovery: {
        mcpServerCard: {
          status: 'pass',
          message: 'Found example-server (v1.0) at /cards/example-server, not shop-admin-2',
        },
        a2aAgentCard: { status: 'pass', message: 'none' },
        other: { status: 'pass', message: 'example-server and example-server answer' },
        last: { status: 'pass', message: 'kept' },
      },
    },
  });
  // under its own key, in a part that is kept whole
  assert.deepEqual(
    scrub('afdocs', { report: { summary: { serverInfo: { name: 'shop-admin', id: 7 } } } }),
    { report: { summary: { serverInfo: { name: 'example-server', id: 7 } } } },
  );
});

test('keeps only the listed fields of an isagentready result', () => {
  const prose = 'general explanation';
  const checkpoint = {
    id: '1.1', checkpoint_id: 'ia.a', name: 'A', status: 'pass', score: 1,
    max_score: 2, applicable: true, detail_url: 'https://isagentready.com/a',
    details: 'found\nset-cookie: d=4',
  };
  const category = { category: 'c', label: 'C', score: 1, max_score: 2 };
  const result = {
    id: UUID, domain: 'example.com', status: 'completed', overall_score: 50,
    letter_grade: 'D', methodology_version: '2027-01',
  };
  const response = {
    ...result,
    issues: [{ recommendation: prose }],
    added_later: prose,
    constructor: prose,
    categories: [{
      ...category,
      description: prose,
      checkpoints: [{
        ...checkpoint,
        why: prose,
        recommendation: prose,
        fix: { summary: prose, steps: [{ action: prose }] },
        code_example: prose,
        references: [{ title: prose }],
      }],
    }],
    training_exposure: {
      summary: prose,
      checks: [{ id: 'te.1', status: 'found', name: 'T', details: prose }],
    },
  };

  assert.deepEqual(scrub('isagentready', response), {
    ...result,
    id: '00000000-0000-0000-0000-000000000000',
    categories: [{
      ...category,
      checkpoints: [{ ...checkpoint, details: 'found\nset-cookie: (removed)' }],
    }],
    training_exposure: { checks: [{ id: 'te.1', status: 'found' }] },
  });
});

test('keeps only the listed fields of an afdocs run', () => {
  const body = 'text from a page';
  const result = { id: 'a', category: 'c', status: 'pass', message: 'm' };
  const definition = { description: 'd', specUrl: 'https://example.com/#a' };
  const tag = { score: 1, grade: 'F', pageCount: 1 };
  const item = { checkId: 'a', category: 'c', weight: 1, proportion: 1 };
  const page = { url: 'https://example.com/', status: 'pass' };
  const response = {
    report: {
      url: 'https://example.com',
      results: [
        { ...result, details: { totalPages: 1, pageResults: [{ ...page, classification: 'html', body, error: body }, { ...page, error: '' }] } },
      ],
      checkDefinitions: { a: { ...definition, added: body } },
      urlTags: { 'https://example.com/': 'home' },
      networkContext: { indicator: 'CI' },
    },
    score: {
      overall: 1,
      grade: 'F',
      checkScores: {},
      tagScores: { home: { ...tag, checks: [{ ...item, pages: [{ ...page, body }] }] } },
      diagnostics: [{ id: 'x', severity: 'info', message: 'm', resolution: 'r', body }],
      resolutions: { a: 'r' },
    },
    added: body,
  };

  assert.deepEqual(scrub('afdocs', response), {
    report: {
      url: 'https://example.com',
      results: [{ ...result, details: { pageResults: [{ ...page, classification: 'html', error: true }, { ...page, error: false }] } }],
      checkDefinitions: { a: definition },
      urlTags: { 'https://example.com/': 'home' },
    },
    score: {
      overall: 1,
      grade: 'F',
      tagScores: { home: { ...tag, checks: [{ ...item, pages: [page] }] } },
      diagnostics: [{ id: 'x', severity: 'info', message: 'm', resolution: 'r' }],
      resolutions: { a: 'r' },
    },
  });
});
