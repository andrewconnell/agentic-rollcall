// An install command counts only on pages that speak for the site's own
// product: the home page, llms.txt and documentation. An article elsewhere can
// explain how to install somebody else's package.
import { TextNode, type HTMLElement, type Node } from 'node-html-parser';
import { sameHostname } from '../own/access.ts';
import {
  BLOCKS, cut, elements, homePage, isHtml, parseHtml, reasonOf, requireAnswer, tagOf, type Check, type SiteContext,
} from '../own/check.ts';
import { docsAddress, docsLinks, docsSign, linkText, postAddress } from '../own/developer.ts';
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

function fromHtml(url: string, root: HTMLElement): Source {
  const found: Source = { url, text: codeText(root), links: [], names: [] };
  for (const element of elements(root)) {
    const tag = tagOf(element);
    const href = tag === 'a' ? element.getAttribute('href') : undefined;
    if (href !== undefined) found.links.push(href.trim());
    if (tag === 'a' || HEADING.test(tag)) {
      found.names.push(linkText(element));
    }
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
function linkedPages(root: HTMLElement, base: URL, site: URL): string[] {
  const onSite = (url: URL): boolean => /^https?:$/.test(url.protocol) && sameHostname(url.hostname, site.hostname)
    && url.href !== base.href && !postAddress(url) && !FILE.test(url.pathname);
  const named = elements(root).flatMap((element) => {
    const url = tagOf(element) === 'a' ? URL.parse(element.getAttribute('href')?.trim() ?? '', base) : null;
    if (url === null) return [];
    url.hash = '';
    const text = linkText(element);
    return likely(text) || likely(lastSegment(url)) ? [url] : [];
  });
  const all = [...named, ...docsLinks(root, base).map((link) => link.url)];
  return [...new Set(all.filter(onSite).map((url) => url.href))].slice(0, LINKED);
}

export const sdkOrCli: Check = {
  rule: 'sdk-or-cli',
  judges: 'site',
  async run(ctx: SiteContext) {
    const { url, root } = await homePage(ctx);
    const base = new URL(url);
    const site = new URL(ctx.site);
    if (!sameHostname(base.hostname, site.hostname)) {
      return { status: 'skip', message: `${ctx.site} redirects to ${base.origin}` };
    }
    let count = 0;
    let named: string | null = null;
    let unread: { reason: unknown } | null = null;
    const look = (source: Source): string | null => {
      count += 1;
      const name = source.names.find((each) => NAMED.test(each));
      if (name !== undefined) named ??= `${cut(source.url)} names "${cut(name.trim())}"`;
      return evidenceOf(source);
    };
    // the home page first, then llms.txt and the pages, each once, to the first find
    const rest = new Set([
      new URL('/llms.txt', site).href,
      ...linkedPages(root, base, site),
      ...ctx.pages.filter((page) => docsAddress(new URL(page))).slice(0, LISTED),
    ]);
    rest.delete(url);
    let found = look(fromHtml(url, root));
    for (const address of rest) {
      if (found !== null) break;
      try {
        const response = await ctx.fetcher.get(address);
        requireAnswer(response);
        const { status, truncated, finalUrl, body } = response;
        if (status !== 200 || truncated || !sameHostname(new URL(finalUrl).hostname, site.hostname)) continue;
        const llms = new URL(address).pathname === '/llms.txt';
        if (isHtml(response) !== llms) {
          found = look(llms ? fromMarkdown(finalUrl, body) : fromHtml(finalUrl, parseHtml(body)));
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
    if (docs !== null) return { status: 'fail', message: `${cut(docs)} is developer documentation, and ${nothing}` };
    const link = docsLinks(root, base).find((each) => !each.hidden);
    return link === undefined
      ? { status: 'skip', message: `no developer documentation was found, and ${nothing}` }
      : { status: 'warn', message: `${url} links to documentation at ${cut(link.url.href)}, but ${nothing}` };
  },
};
