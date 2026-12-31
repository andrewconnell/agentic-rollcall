// Only a site that shows that it has an API is asked for its description.
import { apiSite } from '../own/api.ts';
import { cut, type Check } from '../own/check.ts';

export const openapiPublished: Check = {
  rule: 'openapi-published',
  judges: 'site',
  async run(ctx) {
    const { document, other, sign, failed } = await apiSite(ctx);
    if (document !== null) {
      const { openapi } = document.root;
      const version = openapi === undefined ? 'Swagger 2.0' : `OpenAPI ${cut(String(openapi))}`;
      return { status: 'pass', message: `${cut(document.url)} is ${version}` };
    }
    // what follows says that the site lacks something
    if (failed !== null) throw failed.error;
    if (other !== null) return { status: 'warn', message: `no OpenAPI document was read: ${cut(other)}` };
    if (sign === null) return { status: 'skip', message: 'no sign of an API' };
    return { status: sign.strong ? 'fail' : 'warn', message: `no OpenAPI document was found, and ${cut(sign.why)}` };
  },
};
