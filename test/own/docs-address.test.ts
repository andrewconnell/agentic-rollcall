import { describe, expect, it } from 'vitest';
import {
  docsStrength, isLanguage, namesDeveloperDocs, registrable, subdomainsOf,
} from '../../src/own/docs-address.ts';

describe('docsStrength', () => {
  it.each(['docs', 'doc', 'documentation', 'reference'])('is sure of a part /%s at any depth', (word) => {
    expect(docsStrength(['a', 'b', 'c', word, 'x'], 'a.test')).toBe('unmistakable');
  });

  it.each([
    'api', 'manual', 'guide', 'guides', 'learn', 'help', 'kb', 'tutorial', 'tutorials', 'developer', 'developers', 'dev-docs', 'sdk',
  ])('is not sure of a part /%s', (word) => {
    expect(docsStrength([word, 'x'], 'a.test')).toBe('likely');
  });

  it('takes the surest part', () => expect(docsStrength(['guides', 'docs', 'x'], 'a.test')).toBe('unmistakable'));

  it.each(['docs.a.test', 'developer.a.test', 'developers.a.co.uk', 'www.docs.a.test'])(
    'is sure of the host %s', (host) => expect(docsStrength(['x'], host)).toBe('unmistakable'),
  );

  it.each(['a.test', 'developer.com', 'developer.co.uk', 'help.a.test', 'api.a.test', 'my.docs.a.test'])(
    'reads nothing in the host %s', (host) => expect(docsStrength(['x'], host)).toBeNull(),
  );
});

describe('isLanguage', () => {
  it.each(['en', 'pt-br', 'zh_hans', 'sr-latn-rs', 'zh-hant-tw'])('takes %s', (each) => expect(isLanguage(each)).toBe(true));
  it.each(['go', 'ai', 'v2', 'ui-kit', 'english', ''])('leaves %s', (each) => expect(isLanguage(each)).toBe(false));
});

it('takes no api or manual for the documentation of developers', () => {
  expect(['docs', 'sdk', 'developers', 'reference'].every(namesDeveloperDocs)).toBe(true);
  expect(['api', 'manual', 'learn', 'x'].some(namesDeveloperDocs)).toBe(false);
});

it('splits a host at its registrable domain', () => {
  expect(registrable('docs.a.co.uk')).toBe('a.co.uk');
  expect(subdomainsOf('docs.shop.a.test.')).toEqual(['docs', 'shop']);
  expect(subdomainsOf('10.0.0.1')).toEqual([]);
  expect(subdomainsOf('localhost')).toEqual([]);
});
