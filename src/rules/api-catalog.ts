// A catalog is asked of a site with APIs. A link to API documentation is a weak
// sign of one, so it can only warn.
import { apiSite, notRead, type ApiCatalog } from '../own/api.ts';
import type { Check, Finding } from '../own/check.ts';
import { NotReadError } from '../own/files.ts';

const TYPE = 'application/linkset+json';

function present({ url, type, apis, shaped }: ApiCatalog): Finding {
  const faults: string[] = [];
  if (type !== TYPE) faults.push(`it is served as ${type === '' ? 'no media type' : type}, not ${TYPE}`);
  if (!shaped) faults.push('a relation is not a list of objects with href');
  if (apis.length === 0) faults.push('it lists no API');
  if (faults.length > 0) return { status: 'warn', message: `${url}: ${faults.join('; ')}` };
  return { status: 'pass', message: `${url} lists ${apis.length} ${apis.length === 1 ? 'API' : 'APIs'}` };
}

export const apiCatalog: Check = {
  rule: 'api-catalog',
  judges: 'site',
  async run(ctx) {
    const { catalog, sign, failed } = await apiSite(ctx);
    if (!('none' in catalog)) return present(catalog);
    // what follows says that the site lacks something
    if (catalog.unread !== undefined) throw catalog.unread.error;
    // a file that was not asked for could only add a sign
    if (failed !== null && !(sign?.strong && failed.error instanceof NotReadError)) throw notRead(failed);
    if (sign === null) return { status: 'skip', message: `no sign of an API, and no API catalog: ${catalog.none}` };
    return { status: sign.strong ? 'fail' : 'warn', message: `no API catalog: ${catalog.none}; ${sign.why}` };
  },
};
