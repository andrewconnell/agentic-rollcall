import { cut, pageHtml, type Check } from '../own/check.ts';
import { buttonsOf, type Button } from '../own/controls.ts';

const count = (buttons: number): string => `${buttons} button${buttons === 1 ? '' : 's'}`;

function marked({ element }: Button): string {
  for (const attribute of ['id', 'class']) {
    const value = element.getAttribute(attribute);
    if (value !== undefined && value !== '') return `with ${attribute}="${cut(value)}"`;
  }
  return 'with no id or class';
}

export const buttonNames: Check = {
  rule: 'button-names',
  judges: 'page',
  async run(page) {
    const buttons = buttonsOf(pageHtml(page));
    if (buttons.length === 0) return { status: 'skip', message: 'the page has no button' };
    const unnamed = buttons.filter(({ name }) => name === '');
    if (unnamed.length === 0) return { status: 'pass', message: 'every button has a name' };
    const sure = unnamed.filter(({ unsure }) => !unsure);
    if (sure.length > 0) {
      return { status: 'fail', message: `${count(sure.length)} without a name, the first ${marked(sure[0]!)}` };
    }
    return {
      status: 'warn',
      message: `${count(unnamed.length)} without a name that a style sheet may hide, the first ${marked(unnamed[0]!)}`,
    };
  },
};
