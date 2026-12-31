// What the address of a page says about whether it is documentation. No
// standard names the words, so each has a strength, and only the surest may
// lead a check to a fail.

export type Strength = 'unmistakable' | 'likely';

// parts of a path that hold documentation and hardly anything else
const UNMISTAKABLE = new Set(['docs', 'doc', 'documentation', 'reference', 'api', 'manual']);
// those that say whom it is for; a product can also have a page for developers without documentation
const FOR_DEVELOPERS = new Set([
  'developer', 'developers', 'dev-docs', 'api-docs', 'apidocs', 'api-reference', 'sdk', 'sdks',
]);
// those that other content has too: a travel site has guides
const LIKELY = new Set(['guide', 'guides', 'learn', 'help', 'kb', 'tutorial', 'tutorials', ...FOR_DEVELOPERS]);

// the first name of a host that holds only documentation
const HOSTS = new Set(['docs', 'developer', 'developers']);

/** The strength of one part of a path, in lower case, or null when it names no documentation. */
export function wordStrength(segment: string): Strength | null {
  if (UNMISTAKABLE.has(segment)) return 'unmistakable';
  return LIKELY.has(segment) ? 'likely' : null;
}

/**
 * True for a word that names the documentation of developers. `api` is also where a site keeps its endpoints, such as
 * /api/auth/login, and a product of any kind can have a manual.
 */
export const namesDeveloperDocs = (word: string): boolean =>
  FOR_DEVELOPERS.has(word) || (UNMISTAKABLE.has(word) && word !== 'api' && word !== 'manual');

// second-level names under which a country's domains are registered
const SECOND = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu']);

/** The domain that a host's owner registered, by a guess that knows the usual second-level names. */
export function registrable(hostname: string): string {
  if (/^[\d.]+$|^\[/.test(hostname)) return hostname;                    // an IP address
  const labels = hostname.replace(/\.$/, '').split('.');
  return labels.slice(labels.at(-1)!.length === 2 && SECOND.has(labels.at(-2)!) ? -3 : -2).join('.');
}

/** The names of a host before its registrable domain. */
export function subdomainsOf(hostname: string): string[] {
  const host = hostname.replace(/\.$/, '');
  return host.slice(0, -registrable(hostname).length).split('.').filter((label) => label !== '');
}

/** How sure the parts of a path, in lower case and at any depth, and the host are that a page is documentation. */
export function docsStrength(segments: string[], hostname: string): Strength | null {
  if (HOSTS.has(subdomainsOf(hostname).find((label) => label !== 'www') ?? '')) return 'unmistakable';
  const found = segments.map(wordStrength);
  return found.find((strength) => strength === 'unmistakable') ?? found.find((strength) => strength !== null) ?? null;
}

// a language code, with a script, a region or both
const CODE = /^([a-z]{2})([-_][a-z]{4})?([-_][a-z]{2})?$/;
const LANGUAGES = new Set(('ar bg bn ca cs cy da de el en es et eu fa fi fr ga gl gu he hi hr hu hy id is it ja ka kk '
  + 'km kn ko lt lv mk ml mn mr ms my nb ne nl nn no pa pl pt ro ru sk sl sq sr sv sw ta te th tl tr uk ur uz vi zh')
  .split(' '));

/** True for a part of a path, in lower case, that names a language: `go` and `ai` name none. */
export const isLanguage = (segment: string): boolean => LANGUAGES.has(CODE.exec(segment)?.[1] ?? '');
