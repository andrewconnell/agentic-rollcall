import { cut, pageHtml, type Check } from '../own/check.ts';
import { fieldsOf, type Field } from '../own/controls.ts';

const count = (fields: number): string => `${fields} field${fields === 1 ? '' : 's'}`;

const described = ({ type, name }: Field): string =>
  `of type "${cut(type)}" ${name === '' ? 'without a name' : `with name="${cut(name)}"`}`;

export const formLabels: Check = {
  rule: 'form-labels',
  judges: 'page',
  async run(page) {
    const fields = fieldsOf(pageHtml(page));
    if (fields.length === 0) return { status: 'skip', message: 'the page has no form field' };
    const unlabelled = fields.filter(({ label }) => label === '');
    if (unlabelled.length === 0) return { status: 'pass', message: 'every form field has a label' };
    const bare = unlabelled.filter(({ placeholder, unsure, scripted }) => placeholder === '' && !unsure && !scripted);
    if (bare.length > 0) {
      return { status: 'fail', message: `${count(bare.length)} without a label, the first ${described(bare[0]!)}` };
    }
    return {
      status: 'warn',
      message: `${count(unlabelled.length)} without a label that has a placeholder, may be hidden by a style `
        + `sheet or is named by a script, the first ${described(unlabelled[0]!)}`,
    };
  },
};
