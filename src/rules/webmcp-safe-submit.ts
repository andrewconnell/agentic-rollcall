import { cut, pageHtml, wordsOf, type Check, type Finding } from '../own/check.ts';
import { toolForms, wordsIn, type Field, type ToolForm } from '../own/controls.ts';

const ACTS = new Set(['delete', 'remove', 'pay', 'purchase', 'buy', 'checkout', 'transfer', 'withdraw']);

function isSecret({ element, type }: Field): boolean {
  return type === 'password'
    || wordsOf(element, 'autocomplete').some((word) => word.toLowerCase().startsWith('cc-'));
}

// the words of the submit buttons' names and of the last part of the address
function otherWords({ form, submits }: ToolForm): string[] {
  const path = (form.getAttribute('action') ?? '').split(/[?#]/)[0]!;
  return [...submits, path.split('/').filter(Boolean).at(-1) ?? ''].flatMap(wordsIn);
}

function judge(tool: ToolForm): Finding | null {
  if (!tool.form.hasAttribute('toolautosubmit')) return null;
  const named = `the form "${cut(tool.tool)}" submits by itself`;
  if (tool.fields.some(isSecret)) {
    return { status: 'fail', message: `${named}, and it has a password or payment card field` };
  }
  if (ACTS.has(wordsIn(tool.tool)[0] ?? '')) {
    return { status: 'fail', message: `${named}, and its toolname says that it acts on money or removes something` };
  }
  const word = otherWords(tool).find((each) => ACTS.has(each));
  return word === undefined
    ? null : { status: 'warn', message: `${named}, and its button or address says "${word}"` };
}

export const webmcpSafeSubmit: Check = {
  rule: 'webmcp-safe-submit',
  judges: 'page',
  async run(page) {
    // without a toolname a form is offered as no tool
    const forms = toolForms(pageHtml(page)).filter(({ tool }) => tool !== '');
    if (forms.length === 0) {
      return { status: 'skip', message: 'the page as served has no form with WebMCP attributes and a toolname' };
    }
    const found = forms.map(judge).filter((finding) => finding !== null);
    return found.find(({ status }) => status === 'fail') ?? found[0]
      ?? { status: 'pass', message: 'no sensitive WebMCP form submits by itself' };
  },
};
