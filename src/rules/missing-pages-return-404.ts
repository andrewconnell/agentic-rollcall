import { requireAnswer, type Check } from '../own/check.ts';

// an address that no site has
export const MISSING_PATH = '/rollcall-missing-page-check-7f3a9c';

export const missingPagesReturn404: Check = {
  rule: 'missing-pages-return-404',
  judges: 'site',
  async run({ site, fetcher }) {
    const url = new URL(MISSING_PATH, site).href;
    const response = await fetcher.get(url);
    requireAnswer(response);
    const { status, finalUrl } = response;
    const answered = finalUrl === url ? `${url} answered` : `${url} redirected to ${finalUrl}, which answered`;
    return status === 404 || status === 410
      ? { status: 'pass', message: `${answered} ${status}` }
      : { status: 'fail', message: `${answered} ${status}, not 404 or 410` };
  },
};
