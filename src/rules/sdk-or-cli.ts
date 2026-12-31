// An install command counts only on pages that speak for the site's own
// product: the home page, llms.txt and documentation. An article elsewhere can
// explain how to install somebody else's package.
import { TextNode, type HTMLElement, type Node } from 'node-html-parser';
import { sameHostname } from '../own/access.ts';
import {
  BLOCKS, cut, elements, homePage, isHtml, oneLine, parseHtml, reasonOf, requireAnswer, tagOf, type Check, type SiteContext,
} from '../own/check.ts';
import {
  docsAddress, docsLinks, docsPage, docsSign, linkText, ownSite, postAddress, type DocsLink,
} from '../own/developer.ts';
import { textOf } from '../own/labels.ts';
import { NotReadError, readAddress } from '../own/files.ts';
import { plainAddress } from '../own/links.ts';
import { linksOf, readMarkdown } from '../own/markdown.ts';

const LINKED = 5;          // pages that the home page links
const LISTED = 20;         // documentation pages of the run
const NAMED_PAGES = 5;     // of those read, in a message
const NEAR = 200;          // characters after a download in which its pipe to a shell stands
const BUILT = 400;         // characters after `git clone` in which `make install` stands

const GAP = '[\\x20\\t\\xa0]+';
const command = (words: string): string => words.replaceAll(' ', GAP);
const FLAG = `(?:${GAP}-[\\w-]+)?`;             // as in `apt-get -y install`

// each is followed by what it installs
const INSTALL = new RegExp('(?<![\\p{L}\\p{N}_-])(?:(?:' + [
  'npm (?:install|i|add)', 'pnpm (?:install|i|add|dlx|create)', 'yarn (?:add|global add|dlx|create)',
  'bun (?:install|add|x|create)', 'npx', 'bunx', 'deno (?:add|install)', '(?:poetry|bundle) add',
  '(?:pip3?|pipx|gem|brew|winget|choco|scoop|conda|mamba|helm|snap|vcpkg|nuget) install',
  `(?:apt|apt-get|dnf|yum)${FLAG} install`, 'pacman -S[a-z]*', 'uv (?:add|tool install)', 'composer require',
  'cargo (?:add|install)', 'go (?:get|install)', 'dotnet (?:add package|tool install)', 'Install-Package',
  '(?:dart|flutter) pub add', 'docker (?:pull|run)',
].map(command).join('|') + `)${GAP}[\\p{L}\\p{N}@"'-]`
  // `npm init -y` starts a package of one's own
  + `|${command('npm (?:create|init) ')}[\\p{L}\\p{N}@])`, 'u');

// what a project's file or its manager's own language says
const VERSIONED = String.raw`["'][\w.-]+:[\w.-]+:[^"'\s:]+["']`;
const ENTRY = new RegExp([
  // CocoaPods: a line of its own, as `pod "a" deleted` is what kubectl says. The word
  // comes before the look back, which would else be made from every space
  String.raw`pod(?<=^[ \t]*pod)[ \t]+(["'])[A-Za-z][^"'\n]*\1[ \t]*(?:$|,[ \t]*["'][ \t~<>=!]*\d)`,
  String.raw`\.package\([ \t]*url:`,                                                      // Swift
  String.raw`(?<![\w-])mix[ \t]+deps\.get(?!\w)`, String.raw`\{:\w+,[ \t]*"(?:~>|[<>=]=?)[ \t]*\d`,   // Elixir
  String.raw`(?<![\w-])(?:implementation|api|compile)[ \t]*(?:\([ \t]*)?${VERSIONED}`,        // Gradle
].join('|'), 'm');
const MAVEN = /<dependency>\s*<(?:groupId|artifactId)>/;

const DOWNLOADS = /(?<![\w-])(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)[ \t\xa0]/gi;
const ADDRESS = /https?:\/\/|\w\.[a-z]{2}/i;
const PIPE = /\|[ \t\xa0]*(?:(?:sudo[ \t\xa0]+)?(?:ba)?sh|iex|Invoke-Expression)(?![\w-])/i;

// package registries and releases pages, each with more path after it
const PACKAGE = new RegExp('^(?:www\\.)?(?:' + [
  'npmjs\\.com/package/', 'jsr\\.io/@', 'pypi\\.org/project/', 'rubygems\\.org/gems/', 'packagist\\.org/packages/',
  'crates\\.io/crates/', 'pkg\\.go\\.dev/', 'nuget\\.org/packages/', 'central\\.sonatype\\.com/artifact/',
  'mvnrepository\\.com/artifact/', 'hub\\.docker\\.com/r/', 'formulae\\.brew\\.sh/',
].join('|') + ').|^(?:www\\.)?(?:github\\.com/[^/]+/[^/]+|gitlab\\.com/.+/-)/releases(?:/|$)');

const NAMED = /(?<![\p{Script=Latin}\p{N}])(?:sdks?|cli|command[ -]line)(?![\p{Script=Latin}\p{N}])/iu;
const HEADING = /^h[1-6]$/;
// the texts and addresses of links to where a page says how to install something
const INSTALLS = new RegExp('(?<![\\p{Script=Latin}\\p{N}])(?:getting[\\s_-]*started|quick[\\s_-]?start|install|installation|setup'
  + '|sdks?|libraries|cli|download)(?![\\p{Script=Latin}\\p{N}])', 'iu');
const FILE = /\.(pdf|docx?|zip|gz|tgz|dmg|exe|msi|pkg|deb|rpm|apk|png|jpe?g|svg|mp4)$/i;

const UNREAD = new Set(['script', 'style', 'template', 'noscript']);

// The text with the tags taken out and nothing in their place, as highlighters
// split a command into elements. A block still ends its line. Text that a tab
// or a collapsed section hides counts too: a reader can open it.
export function codeText(root: HTMLElement): string {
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

export const lineAt = (text: string, at: number): string => cut(text.slice(at, at + NEAR + 1).split('\n')[0]!.trim());

/** The first download that is piped to a shell, as its line has it, or null. */
export function pipedDownload(text: string): string | null {
  for (const { index } of text.matchAll(DOWNLOADS)) {
    const near = text.slice(index, index + NEAR).split('\n')[0]!;
    if (PIPE.test(near) && ADDRESS.test(near)) return lineAt(text, index);
  }
  return null;
}

/** The first install command of a text, as its line has it, or null. */
function commandOf(text: string): string | null {
  const found = INSTALL.exec(text) ?? ENTRY.exec(text);
  if (found !== null) return lineAt(text, found.index);
  const piped = pipedDownload(text);
  if (piped !== null) return piped;
  for (const { index } of text.matchAll(/(?<![\w-])git[ \t]+clone[ \t]/g)) {
    if (/(?<![\w-])make[ \t]+install(?![\w-])/.test(text.slice(index, index + BUILT))) return lineAt(text, index);
  }
  const maven = MAVEN.exec(text);
  return maven === null ? null : cut(oneLine(text.slice(maven.index).split('</dependency>', 1)[0]!.slice(0, NEAR)));
}

interface Link { address: string; text: string }
interface Source { url: string; text: string; links: Link[]; headings: string[] }

// a heading left open holds the next, whose text is not its own
const headingText = (element: HTMLElement): string => textOf(element, { ends: (inner) => HEADING.test(tagOf(inner)) });

function fromHtml(url: string, root: HTMLElement): Source {
  const found: Source = { url, text: codeText(root), links: [], headings: [] };
  for (const element of elements(root)) {
    const tag = tagOf(element);
    const href = tag === 'a' ? element.getAttribute('href') : undefined;
    if (href !== undefined) found.links.push({ address: href.trim(), text: linkText(element) });
    else if (HEADING.test(tag)) found.headings.push(headingText(element));
  }
  return found;
}

function fromMarkdown(url: string, body: string): Source {
  const markdown = readMarkdown(body);
  const headings = markdown.lines.filter(({ kind, text }) => kind === 'text' && /^ {0,3}#/.test(text));
  return { url, text: body, links: linksOf(markdown), headings: headings.map((line) => line.text) };
}

function evidenceOf({ url, text, links }: Source): string | null {
  const command = commandOf(text);
  if (command !== null) return `${cut(url)} has the install command "${command}"`;
  for (const { address } of links) {
    const to = URL.parse(address, url);
    if (to !== null && /^https?:$/.test(to.protocol) && PACKAGE.test(`${to.hostname}${to.pathname}`)) {
      return `${cut(url)} links to ${cut(to.href)}`;
    }
  }
  return null;
}

const lastSegment = ({ pathname }: URL): string => pathname.split('/').filter(Boolean).at(-1) ?? '';

/** True for a link to a page that by its text or address says how to install something. */
const showsInstall = (url: URL, text: string): boolean =>
  !postAddress(url) && !FILE.test(url.pathname) && (INSTALLS.test(text) || INSTALLS.test(lastSegment(url)));

const isWeb = (url: URL): boolean => /^https?:$/.test(url.protocol);

// on-site pages that the home page links: those named for installing, then the documentation
function linkedPages({ links }: Source, base: URL, docs: DocsLink[]): string[] {
  const named = links.flatMap(({ address, text }) => {
    const url = URL.parse(address, base);
    if (url === null || !showsInstall(url, text)) return [];
    url.hash = '';
    return [url];
  });
  const onSite = (url: URL): boolean => isWeb(url) && sameHostname(url.hostname, base.hostname)
    && url.href !== base.href && !postAddress(url) && !FILE.test(url.pathname);
  return [...new Set([...named, ...docs.map((link) => link.url)].filter(onSite).map((url) => url.href))];
}

// What was read of the site's documentation, and the first find of each kind that was not.
class Coverage {
  private readonly pages = new Set<string>();       // every page read, as a message names it
  private readonly read = new Set<string>();        // the same to compare, by each address it has
  private readonly linked = new Set<string>();      // documentation that the documentation read links
  private elsewhere: string | null = null;          // documentation on another host of the site
  private missed: string | null = null;
  private leftOut: string | null = null;            // by a limit
  private readonly base: URL;

  constructor(base: URL) {
    this.base = base;
  }

  limit(address: string | undefined): void {
    this.leftOut ??= address ?? null;
  }

  other(address: string): void {
    this.elsewhere ??= address;
  }

  miss(address: string): void {
    this.missed ??= address;
  }

  /** Notes a page that was read. The links of `source` count when it is documentation or llms.txt. */
  page(address: string, source: Source, isDocs: boolean): void {
    this.pages.add(source.url);
    this.read.add(plainAddress(address)).add(plainAddress(source.url));
    // the home page's links are judged by which of them are read
    if (!isDocs || plainAddress(source.url) === plainAddress(this.base.href)) return;
    for (const link of source.links) {
      const url = URL.parse(link.address, source.url);
      if (url === null || !isWeb(url)) continue;
      const isNamed = docsAddress(url) && !FILE.test(url.pathname);
      if (sameHostname(url.hostname, this.base.hostname)) {
        if (isNamed || showsInstall(url, link.text)) this.linked.add(plainAddress(url.href));
      } else if (isNamed && ownSite(url.hostname, this.base.hostname)) {
        this.other(url.href);
      }
    }
  }

  /** The pages that were read, some by name. */
  shown(): string {
    const all = [...this.pages];
    const names = all.slice(0, NAMED_PAGES).map(cut).join(', ');
    return `the ${all.length} ${all.length === 1 ? 'page' : 'pages'} read${all.length > NAMED_PAGES ? ', such as' : ':'} ${names}`;
  }

  /** What is known to be left unread, to end a message with; '' says nothing, not that all was read. */
  gap(): string {
    if (this.elsewhere !== null) return `; the documentation at ${cut(this.elsewhere)} is on another host and was not read`;
    if (this.missed !== null) return `; ${cut(this.missed)} could not be read`;
    if (this.leftOut !== null) return `; not all documentation was read, such as ${cut(this.leftOut)}`;
    const unread = [...this.linked].find((link) => !this.read.has(link) && link !== plainAddress(this.base.href));
    return unread === undefined ? '' : `; not all documentation was read: the pages read link to ${cut(unread)}`;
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
    let named: string | null = null;
    let unread: { reason: unknown } | null = null;
    const coverage = new Coverage(base);
    const look = (address: string, source: Source, isDocs: boolean): string | null => {
      coverage.page(address, source, isDocs);
      const name = [...source.links.map((link) => link.text), ...source.headings].find((each) => NAMED.test(each));
      if (name !== undefined) named ??= `${cut(source.url)} names "${cut(name.trim())}"`;
      return evidenceOf(source);
    };
    const docsOfHome = docsLinks(root, base);
    for (const link of docsOfHome) {
      if (!sameHostname(link.url.hostname, base.hostname)) coverage.other(link.url.href);
    }
    const first = fromHtml(url, root);
    const linked = linkedPages(first, base, docsOfHome);
    const listed = ctx.pages.filter((page) => docsAddress(new URL(page)));
    // the home page first, then llms.txt and the pages, each once, to the first find
    const llms = new URL('/llms.txt', site).href;
    const usual = ['/docs', '/developers'].map((path) => new URL(path, site).href);
    const rest = new Set([llms, ...linked.slice(0, LINKED), ...listed.slice(0, LISTED), ...usual]);
    rest.delete(url);
    coverage.limit([...linked.slice(LINKED), ...listed.slice(LISTED)].find((address) => !rest.has(address)));

    const documentation = new Set([...docsOfHome.map((link) => link.url.href), ...listed]);
    let found = look(url, first, false);
    for (const address of rest) {
      if (found !== null) break;
      const isDocs = documentation.has(address) || docsAddress(new URL(address));
      try {
        const markdown = address === llms;
        const guessed = markdown || (usual.includes(address) && !linked.includes(address)) ? true : undefined;
        const response = ctx.pages.includes(address) ? await ctx.fetcher.get(address)
          : await readAddress(ctx, address, { guessed, ...(!markdown && { page: true }) });
        requireAnswer(response);
        const { status, truncated, finalUrl, body } = response;
        const away = !sameHostname(new URL(finalUrl).hostname, site.hostname);
        if (status !== 200 || truncated || away) {
          if (isDocs && away) coverage.other(finalUrl);
          else if (isDocs && status !== 404 && status !== 410) coverage.miss(address);
          continue;
        }
        const html = isHtml(response);
        if (markdown && !html) {
          found = look(address, fromMarkdown(finalUrl, body), true);
        } else if (!markdown && html) {
          const tree = parseHtml(body);
          // a site that answers every address with one page shows nothing more there
          const shows = body !== home.body
            && (docsAddress(new URL(finalUrl)) || docsPage({ url: address, response, html: tree }) !== null);
          found = look(address, fromHtml(finalUrl, tree), shows);
        } else if (isDocs && !markdown) {
          coverage.miss(address);
        }
      } catch (error) {
        if (!(error instanceof NotReadError)) unread ??= { reason: error };
        else if (isDocs) coverage.miss(address);
      }
    }
    if (found !== null) return { status: 'pass', message: found };
    const nothing = `no install command or package link was found in ${coverage.shown()}`;
    // a list of commands is never full, so nothing here is proof that the site offers none
    if (named !== null) return { status: 'warn', message: `${named}, but ${nothing}${coverage.gap()}` };
    if (unread !== null) throw new Error(reasonOf(unread.reason), { cause: unread.reason });
    const docs = await docsSign(ctx);
    if (docs !== null) {
      return { status: 'warn', message: `${cut(docs)} is developer documentation, but ${nothing}${coverage.gap()}` };
    }
    const link = docsOfHome.find((each) => !each.hidden);
    return link === undefined
      ? { status: 'skip', message: `no developer documentation was found, and ${nothing}` }
      : { status: 'warn', message: `${url} links to documentation at ${cut(link.url.href)}, but ${nothing}${coverage.gap()}` };
  },
};
