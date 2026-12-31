// Pages for the tests of the checks that judge an article.
const ogArticle = '<meta property="og:type" content="article">';

/** Pages that a content system marks as articles in their metadata, although they are none. */
export const STATIC_PAGES: Array<[string, string]> = [
  ['a page about a company', '<h1>Von Hamburg aus in die Welt</h1><p>Seit 1950.</p>'],
  ['a page about a workshop', '<h1>About</h1><p>By Hand, every day.</p>'],
  ['a page about a service', '<h1>Repairs</h1><p>By Appointment Only</p>'],
  ['a page with an author in its menu', '<h1>Team</h1><ul><li class="menu-author">Authors</li></ul>'],
  ['a policy with a date', '<h1>Shipping</h1><p>Last updated <time datetime="2026-01-01">then</time></p>'],
].map(([name, html]) => [name!, `${ogArticle}<article>${html}</article>`]);

/** One text of 4.2 MB under many elements that each look like a byline. */
export const HOSTILE = `${ogArticle}<article>${'<div class="author">'.repeat(95)}${'x &amp; '.repeat(525_000)}`;
