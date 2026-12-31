import { MISSING_PATH, requireAnswer, type Check } from '../own/check.ts';
import { readAddress } from '../own/files.ts';

export const missingPagesReturn404: Check = {
  rule: 'missing-pages-return-404',
  judges: 'site',
  async run(ctx) {
    const url = new URL(MISSING_PATH, ctx.site).href;
    const response = await readAddress(ctx, url, { page: true, guessed: true });
    requireAnswer(response);
    const { status, finalUrl } = response;
    const answered = finalUrl === url ? `${url} answered` : `${url} redirected to ${finalUrl}, which answered`;
    return status === 404 || status === 410
      ? { status: 'pass', message: `${answered} ${status}` }
      : { status: 'fail', message: `${answered} ${status}, not 404 or 410` };
  },
};
