import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('page-language', html);

const failed = (message: string) => ({ status: 'fail', message });

describe('page-language', () => {
  it.each(['en', 'en-US', 'zh-Hant-TW', 'ast', 'x-pig', 'sr-Latn'])('passes %s', async (lang) => {
    await expect(run(`<!DOCTYPE html><html lang="${lang}"><body>`)).resolves.toEqual({
      status: 'pass', message: `the page declares lang="${lang}"`,
    });
  });

  it('reads the names in any case', async () => {
    await expect(run('<HTML LANG=fr>')).resolves.toEqual({ status: 'pass', message: 'the page declares lang="fr"' });
  });

  it.each(['<html>', '<html lang="">', '<html lang="  ">', '<html lang>'])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(failed('<html> declares no lang'));
  });

  it.each(['english', 'en_US', 'e', 'x', 'en-'])('fails the invalid code %s', async (lang) => {
    await expect(run(`<html lang="${lang}">`)).resolves.toEqual(failed(`lang="${lang}" is not a language code`));
  });

  it('fails a document with no html element', async () => {
    await expect(run('<p lang="en">text')).resolves.toEqual(failed('the page has no <html> element to declare a lang'));
  });
});
