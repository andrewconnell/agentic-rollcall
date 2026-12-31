import { cut, oneLine, pageHtml, type Check, type Finding } from '../own/check.ts';
import { toolForms, type Field, type ToolForm } from '../own/controls.ts';

const VALID = /^[A-Za-z0-9_.-]{1,128}$/;
const SAYS_NOTHING = new Set(['form', 'tool', 'submit', 'action', 'test', 'mytool', 'untitled']);

const says = (element: Field['element'], attribute: string): boolean =>
  oneLine(element.getAttribute(attribute) ?? '') !== '';

// by name, and whether anything describes it; the browser takes these in turn
function parametersOf({ fields }: ToolForm): Map<string, boolean> {
  const parameters = new Map<string, boolean>();
  for (const { element, type, name, label } of fields) {
    if (name === '') continue;
    const key = type === 'radio' ? `radio ${name}` : `${parameters.size} ${name}`;
    const described = label !== '' || says(element, 'toolparamdescription') || says(element, 'aria-description');
    parameters.set(key, described || parameters.get(key) === true);
  }
  return parameters;
}

function judge(form: ToolForm): Finding | null {
  const { tool, description } = form;
  const named = tool === '' ? 'a form' : `the form "${cut(tool)}"`;
  if (tool === '' || description === '') {
    return { status: 'fail', message: `${named} lacks toolname or tooldescription, so it is offered as no tool` };
  }
  const parameters = [...parametersOf(form)];
  const bare = parameters.filter(([, described]) => !described);
  if (parameters.length > 0 && bare.length === parameters.length) {
    const what = parameters.length === 1 ? 'parameter and it is not' : 'parameters and none is';
    return { status: 'fail', message: `${named} has ${parameters.length} ${what} described` };
  }
  if (!VALID.test(tool) || SAYS_NOTHING.has(tool.toLowerCase().replace(/\d/g, ''))) {
    return { status: 'warn', message: `the toolname "${cut(tool)}" is not valid or does not say what the form does` };
  }
  if (bare.length === 0) return null;
  const first = bare[0]![0].slice(bare[0]![0].indexOf(' ') + 1);
  return {
    status: 'warn',
    message: `${named} does not describe ${bare.length} of ${parameters.length} parameters, the first "${cut(first)}"`,
  };
}

export const webmcpFormDescriptions: Check = {
  rule: 'webmcp-form-descriptions',
  judges: 'page',
  async run(page) {
    const forms = toolForms(pageHtml(page));
    if (forms.length === 0) return { status: 'skip', message: 'the page as served has no form with WebMCP attributes' };
    const found = forms.map(judge).filter((finding) => finding !== null);
    return found.find(({ status }) => status === 'fail') ?? found[0]
      ?? { status: 'pass', message: 'every WebMCP form is named and described, with its parameters' };
  },
};
