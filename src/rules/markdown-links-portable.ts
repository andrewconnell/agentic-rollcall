// Only 404 and 410, or under a markdown address the web page that the site
// answers for no file, make a link broken. A link that could not be read is left out: the form of the links is
// judged without it.
import { cut, isHtml, requireAnswer, type SiteContext } from '../own/check.ts';
import { readAddress, unreadWords } from '../own/files.ts';
import { evenly, webAddresses } from '../own/links.ts';
import { linksOf } from '../own/markdown.ts';
import { copyCheck, missingBody } from '../own/markdown-copy.ts';

const TESTED = 5;
const MARKDOWN_PATH = /\.mdx?$/i;

type Form = 'full' | 'root' | 'path' | 'other';

// how an address is written, or null when it is not judged
function formOf(address: string): Form | null {
  if (address === '' || address.startsWith('#') || /[{}$<>]/.test(address)) return null;
  if (address.includes('@') && !address.includes('/')) return null;
  if (/^https?:\/\//i.test(address)) return 'full';
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(address)?.[1];
  if (scheme !== undefined && !/^https?$/i.test(scheme)) return null;
  if (address.startsWith('/')) return 'root';
  const path = address.split(/[?#]/, 1)[0]!;
  return address.startsWith('./') || address.startsWith('../') || address.includes('/')
    || /\.(?:mdx?|html?)$/i.test(path) ? 'path' : 'other';
}

type State = 'fine' | 'broken' | 'page';   // `page`: a markdown address that leads to a web page

async function test(ctx: SiteContext, link: string): Promise<{ link: string; state: State }> {
  const file = MARKDOWN_PATH.test(new URL(link).pathname);
  const response = await readAddress(ctx, link, { page: true, body: file ? 'markdown' : false });
  requireAnswer(response);
  let state: State = response.status === 404 || response.status === 410 ? 'broken' : 'fine';
  if (file && response.status === 200 && isHtml(response)) {
    // a real file can start with `<div>`; only the site's answer for no file shows that there is none
    state = MARKDOWN_PATH.test(new URL(response.finalUrl).pathname) && response.body === await missingBody(ctx)
      ? 'broken' : 'page';
  }
  return { link, state };
}

export const markdownLinksPortable = copyCheck('markdown-links-portable', async ({ url, markdown }, ctx) => {
  const judged = [...new Set(linksOf(markdown).map((link) => link.address))].flatMap((address) => {
    const form = formOf(address);
    return form === null ? [] : [{ address, form }];
  });
  if (judged.length === 0) return { status: 'pass', message: `${url} has no link to judge` };

  const { origin } = new URL(ctx.site);
  const candidates = webAddresses(judged.filter(({ form }) => form !== 'other').map(({ address }) => address), url)
    .filter((link) => new URL(link).origin === origin);
  const answers = await Promise.allSettled(evenly(candidates, TESTED).map((link) => test(ctx, link)));
  const read = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
  const broken = read.filter(({ state }) => state === 'broken');
  const pages = read.filter(({ state }) => state === 'page');

  const of = (wanted: Form): string[] => judged.filter(({ form }) => form === wanted).map(({ address }) => address);
  const [root, path, other] = [of('root'), of('path'), of('other')];
  const found = [
    ...(path.length > 0 ? [`${path.length} depend on the folder of the page, such as ${cut(path[0]!)}`] : []),
    ...(root.length > 0 ? [`${root.length} start at the site's root, such as ${cut(root[0]!)}`] : []),
    ...(other.length > 0 ? [`${other.length} are no full address, such as ${cut(other[0]!)}`] : []),
  ];
  const allFull = found.length === 0;
  let message = `${url}: ${judged.length} links, ${allFull ? 'all with a full address' : found.join(', ')}; `
    + `${broken.length} of ${read.length} tested on the site are broken`;
  if (broken.length > 0) message += `: ${broken.map(({ link }) => cut(link)).join(', ')}`;
  if (pages.length > 0) {
    message += `; ${pages.length} markdown addresses lead to a web page, such as ${cut(pages[0]!.link)}`;
  }
  message += unreadWords(answers.flatMap((answer) => (answer.status === 'rejected' ? [answer.reason as unknown] : [])));

  // at least 2 and 10% or more, or at least 2 and half or more, in whole numbers
  if ((path.length >= 2 && path.length * 10 >= judged.length) || (broken.length >= 2 && broken.length * 2 >= read.length)) {
    return { status: 'fail', message };
  }
  return { status: allFull && broken.length === 0 && pages.length === 0 ? 'pass' : 'warn', message };
});
