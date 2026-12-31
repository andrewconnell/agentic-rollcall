// An install command counts only on pages that speak for the site's own
// product: the home page, llms.txt and documentation. An article elsewhere can
// explain how to install somebody else's package.
import { TextNode, type HTMLElement, type Node } from 'node-html-parser';
import { sameHostname } from '../own/access.ts';
import {
  BLOCKS, cut, elements, homePage, isHtml, parseHtml, reasonOf, requireAnswer, tagOf, type Check, type SiteContext,
} from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';
import {
  docsAddress, docsLinks, docsPage, docsSign, linkText, ownSite, postAddress, type DocsLink,
} from '../own/developer.ts';
import { textOf } from '../own/labels.ts';
import { linksOf, readMarkdown } from '../own/markdown.ts';

const LINKED = 5;          // pages that the home page links
const LISTED = 20;         // documentation pages of the run
const NEAR = 200;          // characters after `curl` in which its pipe to a shell stands

const INSTALL = new RegExp('(?<![\\p{L}\\p{N}_-])(?:' + [
  'npm[ \\t\\xa0]+(?:install|i|add|create)', '(?:pnpm|yarn|bun|poetry|bundle)[ \\t\\xa0]+add', 'npx',
  '(?:pip3?|pipx|gem|brew|apt|apt-get|winget|choco|scoop)[ \\t\\xa0]+install',
  'uv[ \\t\\xa0]+(?:add|tool[ \\t\\xa0]+install)', 'composer[ \\t\\xa0]+require', 'cargo[ \\t\\xa0]+(?:add|install)',
  'go[ \\t\\xa0]+(?:get|install)', 'dotnet[ \\t\\xa0]+(?:add[ \\t\\xa0]+package|tool[ \\t\\xa0]+install)',
  'Install-Package', 'docker[ \\t\\xa0]+(?:pull|run)',
].join('|') + ')[ \\t\\xa0]+[\\p{L}\\p{N}@"\'-]', 'u');

const PIPE = /\|[ \t]*(?:sudo[ \t]+)?(?:ba)?sh(?![\w-])/;

// package registries and releases pages, each with more path after it
const PACKAGE = new RegExp('^(?:www\\.)?(?:' + [
  'npmjs\\.com/package/', 'jsr\\.io/@', 'pypi\\.org/project/', 'rubygems\\.org/gems/', 'packagist\\.org/packages/',
  'crates\\.io/crates/', 'pkg\\.go\\.dev/', 'nuget\\.org/packages/', 'central\\.sonatype\\.com/artifact/',
  'mvnrepository\\.com/artifact/', 'hub\\.docker\\.com/r/', 'formulae\\.brew\\.sh/',
].join('|') + ').|^(?:www\\.)?(?:github\\.com/[^/]+/[^/]+|gitlab\\.com/.+/-)/releases(?:/|$)');

const NAMED = /(?<![\p{Script=Latin}\p{N}])(?:sdks?|cli|command[ -]line)(?![\p{Script=Latin}\p{N}])/iu;
const HEADING = /^h[1-6]$/;
const LIKELY = new Set(['sdk', 'sdks', 'cli', 'install', 'installation', 'quickstart', 'libraries', 'download']);
const FILE = /\.(pdf|docx?|zip|gz|tgz|dmg|exe|msi|pkg|deb|rpm|apk|png|jpe?g|svg|mp4)$/i;

const UNREAD = new Set(['script', 'style', 'template', 'noscript']);

// The text with the tags taken out and nothing in their place, as highlighters
// split a command into elements. A block still ends its line. Text that a tab
// or a collapsed section hides counts too: a reader can open it.
function codeText(root: HTMLElement): string {
  let text = '';
  const left: Array<Node | null> = [root];       // null ends a block
  for (let node = left.pop(); node !== undefined; node = left.pop()) {
    if (node === null) text += '\n';
    else if (node instanceof TextNode) text += node.text;
    else {
      const element = node as HTMLElement;
      if (UNREAD.has(tagOf(element))) continue;
      if (BLOCKS.has(tagOf(element))) {
        text += '\n';
        left.push(null);
      }
      for (let index = element.childNodes.length - 1; index >= 0; index -= 1) left.push(element.childNodes[index]!);
    }
  }
  return text;
}

const lineAt = (text: string, at: number): string => cut(text.slice(at, at + NEAR + 1).split('\n')[0]!.trim());

/** The first install command of a text, as its line has it, or null. */
function commandOf(text: string): string | null {
  const found = INSTALL.exec(text);
  if (found !== null) return lineAt(text, found.index);
  for (const { index } of text.matchAll(/(?<![\w-])(?:curl|wget)[ \t]/g)) {
    const near = text.slice(index, index + NEAR).split('\n')[0]!;
    if (PIPE.test(near) && /https?:\/\//.test(near)) return lineAt(text, index);
  }
  return null;
}

interface Source { url: string; text: string; links: string[]; names: string[] }   // names: link texts and headings

// a heading left open holds the next, whose text is not its own
const headingText = (element: HTMLElement): string => textOf(element, { ends: (inner) => HEADING.test(tagOf(inner)) });

function fromHtml(url: string, root: HTMLElement): Source {
  const found: Source = { url, text: codeText(root), links: [], names: [] };
  for (const element of elements(root)) {
    const tag = tagOf(element);
    const href = tag === 'a' ? element.getAttribute('href') : undefined;
    if (href !== undefined) found.links.push(href.trim());
    if (tag === 'a') found.names.push(linkText(element));
    else if (HEADING.test(tag)) found.names.push(headingText(element));
  }
  return found;
}

function fromMarkdown(url: string, body: string): Source {
  const markdown = readMarkdown(body);
  const links = linksOf(markdown);
  const headings = markdown.lines.filter(({ kind, text }) => kind === 'text' && /^ {0,3}#/.test(text));
  return {
    url, text: body, links: links.map((link) => link.address),
    names: [...links.map((link) => link.text), ...headings.map((line) => line.text)],
  };
}

function evidenceOf({ url, text, links }: Source): string | null {
  const command = commandOf(text);
  if (command !== null) return `${cut(url)} has the install command "${command}"`;
  for (const link of links) {
    const to = URL.parse(link, url);
    if (to !== null && /^https?:$/.test(to.protocol) && PACKAGE.test(`${to.hostname}${to.pathname}`)) {
      return `${cut(url)} links to ${cut(to.href)}`;
    }
  }
  return null;
}

const lastSegment = ({ pathname }: URL): string => pathname.split('/').filter(Boolean).at(-1) ?? '';

const likely = (text: string): boolean => text.toLowerCase().split(/[^\p{Script=Latin}\p{N}]+/u)
  .some((word) => LIKELY.has(word));

// on-site pages that the home page links: those named for installing, then the documentation
function linkedPages(root: HTMLElement, base: URL, docs: DocsLink[]): string[] {
  const onSite = (url: URL): boolean => /^https?:$/.test(url.protocol) && sameHostname(url.hostname, base.hostname)
    && url.href !== base.href && !postAddress(url) && !FILE.test(url.pathname);
  const named = elements(root).flatMap((element) => {
    const url = tagOf(element) === 'a' ? URL.parse(element.getAttribute('href')?.trim() ?? '', base) : null;
    if (url === null) return [];
    url.hash = '';
    const text = linkText(element);
    return likely(text) || likely(lastSegment(url)) ? [url] : [];
  });
  const all = [...named, ...docs.map((link) => link.url)];
  return [...new Set(all.filter(onSite).map((url) => url.href))];
}

// an address without its fragment and closing slash, to compare two of them
const plain = (address: string): string => address.replace(/#.*$/, '').replace(/\/$/, '');

// What was read of the site's documentation, and what of it was not. A site is
// failed only when nothing was left out.
class Coverage {
  private readonly read = new Set<string>();
  private readonly linked = new Set<string>();      // documentation that the pages read link
  private readonly pages = new Set<string>();       // those read that are documentation by two signs
  private elsewhere: string | null = null;          // documentation on another host of the site
  private missed: string | null = null;
  private cutShort: string | null = null;
  private readonly base: URL;

  constructor(base: URL) {
    this.base = base;
  }

  cut(address: string | undefined): void {
    this.cutShort ??= address ?? null;
  }

  other(address: string): void {
    this.elsewhere ??= address;
  }

  miss(address: string): void {
    this.missed ??= address;
  }

  page(address: string, response: Fetched, html: HTMLElement | null, links: string[]): void {
    this.read.add(plain(address)).add(plain(response.finalUrl));
    const sign = html !== null && docsPage({ url: address, response, html }) !== null;
    if (sign) this.pages.add(plain(response.finalUrl));
    // the home page's links are judged by which of them are read
    const final = new URL(response.finalUrl);
    if (plain(final.href) === plain(this.base.href) || (!sign && !docsAddress(final) && html !== null)) return;
    for (const link of links) {
      const url = URL.parse(link, final);
      if (url === null || !/^https?:$/.test(url.protocol) || !docsAddress(url) || FILE.test(url.pathname)
        || !ownSite(url.hostname, this.base.hostname)) continue;
      url.hash = '';
      if (sameHostname(url.hostname, this.base.hostname)) this.linked.add(plain(url.href));
      else this.other(url.href);
    }
  }

  /** Why the evidence is not full, or null when it is. */
  gap(): string | null {
    if (this.elsewhere !== null) return `the documentation at ${cut(this.elsewhere)} is on another host and was not read`;
    if (this.missed !== null) return `${cut(this.missed)} could not be read`;
    const unread = this.cutShort ?? [...this.linked].find((link) => !this.read.has(link) && link !== plain(this.base.href));
    if (unread !== undefined) return `not all documentation pages were read, such as ${cut(unread)}`;
    return this.pages.size < 2 ? 'only one documentation page was read' : null;
  }
}

export const sdkOrCli: Check = {
  rule: 'sdk-or-cli',
  judges: 'site',
  async run(ctx: SiteContext) {
    const { url, response: home, root } = await homePage(ctx);
    const base = new URL(url);
    const site = new URL(ctx.site);
    if (!sameHostname(base.hostname, site.hostname)) {
      return { status: 'skip', message: `${ctx.site} redirects to ${base.origin}` };
    }
    let count = 0;
    let named: string | null = null;
    let unread: { reason: unknown } | null = null;
    const coverage = new Coverage(base);
    const look = (source: Source): string | null => {
      count += 1;
      const name = source.names.find((each) => NAMED.test(each));
      if (name !== undefined) named ??= `${cut(source.url)} names "${cut(name.trim())}"`;
      return evidenceOf(source);
    };
    const docsOfHome = docsLinks(root, base);
    for (const link of docsOfHome) {
      if (!sameHostname(link.url.hostname, base.hostname)) coverage.other(link.url.href);
    }
    const linked = linkedPages(root, base, docsOfHome);
    const listed = ctx.pages.filter((page) => docsAddress(new URL(page)));
    // the home page first, then llms.txt and the pages, each once, to the first find
    const rest = new Set([
      new URL('/llms.txt', site).href,
      ...linked.slice(0, LINKED),
      ...listed.slice(0, LISTED),
      ...['/docs', '/developers'].map((path) => new URL(path, site).href),
    ]);
    rest.delete(url);
    const documentation = new Set([...docsOfHome.map((link) => link.url.href), ...listed]);
    coverage.cut([...linked.slice(LINKED), ...listed.slice(LISTED)]
      .find((address) => documentation.has(address) && !rest.has(address)));

    const first = fromHtml(url, root);
    coverage.page(url, home, root, first.links);
    let found = look(first);
    for (const address of rest) {
      if (found !== null) break;
      const isDocs = documentation.has(address) || docsAddress(new URL(address));
      try {
        const response = await ctx.fetcher.get(address);
        requireAnswer(response);
        const { status, truncated, finalUrl, body } = response;
        const away = !sameHostname(new URL(finalUrl).hostname, site.hostname);
        if (status !== 200 || truncated || away) {
          if (isDocs && away) coverage.other(finalUrl);
          else if (isDocs && status !== 404 && status !== 410) coverage.miss(address);
          continue;
        }
        const markdown = new URL(address).pathname === '/llms.txt';
        const html = isHtml(response);
        if (markdown && !html) {
          const source = fromMarkdown(finalUrl, body);
          coverage.page(address, response, null, source.links);
          found = look(source);
        } else if (!markdown && html) {
          const tree = parseHtml(body);
          const source = fromHtml(finalUrl, tree);
          // a site that answers every address with one page shows nothing more there
          coverage.page(address, response, body === home.body ? null : tree, body === home.body ? [] : source.links);
          found = look(source);
        } else if (isDocs && !markdown) {
          coverage.miss(address);
        }
      } catch (error) {
        unread ??= { reason: error };
      }
    }
    if (found !== null) return { status: 'pass', message: found };
    const nothing = `no install command or package link was found in ${count} ${count === 1 ? 'page' : 'pages'} read`;
    if (named !== null) return { status: 'warn', message: `${named}, but ${nothing}` };
    if (unread !== null) throw new Error(reasonOf(unread.reason), { cause: unread.reason });
    const docs = await docsSign(ctx);
    if (docs !== null) {
      const gap = coverage.gap();
      const message = `${cut(docs)} is developer documentation, and ${nothing}`;
      return gap === null ? { status: 'fail', message } : { status: 'warn', message: `${message}; ${gap}` };
    }
    const link = docsOfHome.find((each) => !each.hidden);
    return link === undefined
      ? { status: 'skip', message: `no developer documentation was found, and ${nothing}` }
      : { status: 'warn', message: `${url} links to documentation at ${cut(link.url.href)}, but ${nothing}` };
  },
};
