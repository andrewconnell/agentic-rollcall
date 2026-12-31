import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';
import { BROKEN, ld } from './ld.ts';

const run = (html: string) => judgePage('faq-structured-data', html);
const question = { '@type': 'Question', name: 'Why?' };
const titled = '<h2>FAQ</h2><h3>Why?</h3><p>a</p><h3>How?</h3>';
const listed = '<details><summary>Why?</summary></details>'.repeat(3);
const failed = { status: 'fail', message: 'the page shows an FAQ (first question: Why?) and has no FAQPage or QAPage markup' };
const skipped = { status: 'skip', message: 'no visible FAQ and no FAQ markup' };

describe('faq-structured-data', () => {
  it.each([
    ld({ '@type': 'FAQPage', mainEntity: [question] }),
    ld({ '@type': 'QAPage', mainEntity: question }),
    ld({ '@type': 'FAQPage', mainEntity: { '@id': '#q' } }, { ...question, '@id': '#q' }),
    '<div itemtype="https://schema.org/FAQPage"><div itemtype="https://schema.org/Question">',
    '<div typeof="FAQPage"><div typeof="Question">',
  ])('passes FAQ markup: %s', async (markup) => {
    await expect(run(titled + markup)).resolves
      .toEqual({ status: 'pass', message: 'the FAQ markup holds a question' });
  });

  it.each([ld({ '@type': 'FAQPage' }), ld({ '@type': 'FAQPage', mainEntity: [{ '@type': 'Thing' }, 'x', { '@id': '#elsewhere' }] }),
    '<div itemtype="https://schema.org/FAQPage">'])('warns about markup without a Question: %s', async (html) => {
    await expect(run(html)).resolves
      .toEqual({ status: 'warn', message: 'the FAQ markup has no Question' });
  });

  it.each([
    titled,
    '<h1>Frequently Asked Questions about us</h1><button>Why?</button><button>How？</button>',
    '<header><h1>FAQs</h1></header><dl><dt>Why?</dt><dd>a</dd><dt>How?</dt></dl>',
    '<h2>FAQ</h2><h3><button>Why?</button></h3><h4>Billing</h4><h3><button>How?</button></h3>',
  ])('fails a titled FAQ without markup: %s', async (html) => {
    await expect(run(html)).resolves.toEqual(failed);
  });

  it('warns in place of fail beside a broken block', async () => {
    await expect(run(titled + BROKEN)).resolves.toEqual({
      status: 'warn',
      message: 'the page shows an FAQ (first question: Why?) and no FAQ markup was read;'
        + ' fix structured-data-valid first, as a block is broken',
    });
  });

  it.each([listed, '<dl><dt>Why?</dt><dt>How?</dt><dt>Who?</dt></dl>'])(
    'warns about a list of questions without a heading: %s', async (html) => {
      await expect(run(html)).resolves.toEqual({
        status: 'warn', message: 'the page lists 3 questions (first: Why?) without FAQ markup',
      });
    });

  it.each([
    ['nothing', ''],
    ['one question in a titled section', '<h2>FAQ</h2><h3>Why?</h3><p>How?</p>'],
    ['one accordion item', '<h2>FAQ</h2><h3><button>Why?</button></h3>'],
    ['a summary with a heading inside', '<h2>FAQ</h2><details><summary><h3>Why?</h3></summary></details>'],
    ['questions among headings', '<h2>Why?</h2><h2>How?</h2><h2>Who?</h2>'],
    ['a call to action after one question', '<h2>FAQ</h2><h3>Is it free?</h3><p>Yes.</p><h2>Ready to start?</h2>'],
    ['an FAQ teaser before question headings of its level', '<h2>FAQ</h2><h2>Why?</h2><h2>How?</h2>'],
    ['question headings above its level', '<h3>FAQ</h3><h2>Why?</h2><h4>How?</h4>'],
    ['questions after the section ends', '<h2>FAQ</h2><h3>Why?</h3><h2>Next</h2><h3>How?</h3>'],
    ['questions in navigation and asides', '<nav><h2>FAQ</h2><button>Why?</button><button>How?</button></nav>'
      + '<aside><dl><dt>Why?</dt><dt>How?</dt><dt>Who?</dt></dl></aside><h2>FAQ</h2>'
      + '<header><button>Why?</button></header><footer><button>How?</button></footer>'],
    ['hidden questions', `<div hidden>${titled}</div><template>${listed}</template>`],
    ['two summaries', '<details><summary>Why?</summary></details>'.repeat(2)],
    ['a heading that only mentions it', '<h2>Our FAQ</h2><h3>Why?</h3><h3>How?</h3>'],
    ['a fifth-level heading', '<h5>FAQ</h5><h3>Why?</h3><h3>How?</h3>'],
  ])('skips %s', async (_name, html) => {
    await expect(run(html)).resolves.toEqual(skipped);
  });

  it('stays fast on many references to a node of many types', { timeout: 2000 }, async () => {
    const types = Array.from({ length: 30_000 }, (_, index) => `T${index}`);
    const references = Array.from({ length: 30_000 }, () => ({ '@id': '#x' }));
    await expect(run(ld({ '@type': types, '@id': '#x' }, { '@type': 'FAQPage', mainEntity: references })))
      .resolves.toHaveProperty('status', 'warn');
  });

  it('stays fast on deeply nested candidates', async () => {
    await expect(run('<button>'.repeat(100_000))).resolves.toEqual(skipped);
  });
});
