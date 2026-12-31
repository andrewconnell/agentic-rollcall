// The form fields, buttons and WebMCP forms of a page, with the names that they
// have for accessibility software.
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, isUnshown, oneLine, roleOf, tagOf } from './check.ts';
import { labelReader, textOf, titled } from './labels.ts';

export interface Field {
  element: HTMLElement;
  type: string;
  name: string;
  label: string;               // its accessible name without the placeholder, '' for none
  placeholder: string;
  unsure: boolean;             // a style sheet may hide it from everyone
}
export interface Button { element: HTMLElement; name: string; unsure: boolean }
export interface ToolForm {
  form: HTMLElement;
  tool: string;
  description: string;
  fields: Field[];
  submits: string[];
}

const NOT_FIELDS = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
const BUTTON_TYPES = new Set(['submit', 'reset', 'button', 'image']);
const NAMED_BY_BROWSER: ReadonlyMap<string, string> = new Map([['submit', 'Submit'], ['reset', 'Reset']]);
const NOT_IN_A_LABEL = new Set(['select', 'textarea', 'button']);
const UNSURE = /hidden|d-none|invisible|sr-only|visually|honeypot|hp-|captcha/i;
const INVISIBLE = /(?:^|;)\s*visibility\s*:\s*hidden/i;

// what no one sees or can use, with all under it
const isGone = (element: HTMLElement): boolean => isUnshown(element)
  || INVISIBLE.test(element.getAttribute('style') ?? '')
  || (tagOf(element) === 'fieldset' && element.hasAttribute('disabled'));

const isUsed = (element: HTMLElement): boolean =>
  !element.hasAttribute('disabled') && element.getAttribute('tabindex')?.trim() !== '-1';

// the elements that a `<label>` can name
const LABELABLE = new Set(['button', 'input', 'meter', 'output', 'progress', 'select', 'textarea']);
const isLabelable = (element: HTMLElement): boolean =>
  LABELABLE.has(tagOf(element)) && !(tagOf(element) === 'input' && inputType(element) === 'hidden');

const isUnsure = (element: HTMLElement): boolean => UNSURE.test(element.getAttribute('class') ?? '');

const inputType = (element: HTMLElement): string => element.getAttribute('type')?.trim().toLowerCase() || 'text';

const typeOfControl = (element: HTMLElement): string =>
  (tagOf(element) === 'input' ? inputType(element) : tagOf(element));

const isField = (element: HTMLElement): boolean => (tagOf(element) === 'input'
  ? !NOT_FIELDS.has(inputType(element)) : ['select', 'textarea'].includes(tagOf(element)));

const isButton = (element: HTMLElement): boolean => tagOf(element) === 'button' || roleOf(element) === 'button'
  || (tagOf(element) === 'input' && BUTTON_TYPES.has(inputType(element)));

interface Naming { labelledBy(element: HTMLElement): string; labelled(element: HTMLElement): string }

// Reads the two names that another element gives a control. A label is read
// without the labels inside it, which tags left open make, so that each part of
// a page is read for one label only.
function naming(root: HTMLElement): Naming {
  const all = elements(root);
  const read = new Map<HTMLElement, string>();
  const textOfLabel = (label: HTMLElement): string => {
    const text = read.get(label) ?? cut(textOf(label, {
      skips: (element) => NOT_IN_A_LABEL.has(tagOf(element)) || (element !== label && tagOf(element) === 'label'),
    }));
    read.set(label, text);
    return text;
  };
  const byFor = new Map<string, HTMLElement>();
  const around = new Map<HTMLElement, HTMLElement>();       // the label that holds a control and names it
  for (const element of all) {
    if (tagOf(element) !== 'label') continue;
    const id = element.getAttribute('for');
    if (id !== undefined) {
      // it names what `for` points at, and nothing that it holds
      if (id !== '' && !byFor.has(id)) byFor.set(id, element);
      continue;
    }
    // without the labels inside it, so each element is walked for one label only
    const first = elements(element, (under) => tagOf(under) === 'label').find(isLabelable);
    if (first !== undefined) around.set(first, element);
  }
  return {
    labelledBy: labelReader(all),
    labelled(element) {
      if (!isLabelable(element)) return '';
      const own = byFor.get(element.getAttribute('id') ?? '');
      const wrapping = around.get(element);
      return (own === undefined ? '' : textOfLabel(own)) || (wrapping === undefined ? '' : textOfLabel(wrapping));
    },
  };
}

function fieldOf(element: HTMLElement, { labelledBy, labelled }: Naming): Field {
  return {
    element,
    type: typeOfControl(element),
    name: element.getAttribute('name') ?? '',
    label: labelledBy(element) || oneLine(element.getAttribute('aria-label') ?? '') || labelled(element)
      || titled(element),
    placeholder: oneLine(element.getAttribute('placeholder') ?? ''),
    unsure: isUnsure(element),
  };
}

// a button's text without the buttons inside it, so that each part of a page is
// read once however many tags are left open
function ownText(button: HTMLElement): string {
  return textOf(button, {
    skips: (element) => isUnshown(element) || (element !== button
      && (tagOf(element) === 'button' || (tagOf(button) !== 'button' && roleOf(element) === 'button'))),
  });
}

function buttonOf(element: HTMLElement, { labelledBy, labelled }: Naming): Button {
  const type = tagOf(element) === 'input' ? inputType(element) : '';
  // the browser names a submit or reset button that has no value attribute
  const own = type === 'image' ? element.getAttribute('alt')
    : BUTTON_TYPES.has(type) ? element.getAttribute('value') ?? NAMED_BY_BROWSER.get(type) : undefined;
  return {
    element,
    name: labelledBy(element) || oneLine(element.getAttribute('aria-label') ?? '') || labelled(element)
      || ownText(element) || oneLine(own ?? '') || titled(element),
    unsure: isUnsure(element),
  };
}

const controls = (root: HTMLElement, is: (element: HTMLElement) => boolean): HTMLElement[] =>
  elements(root, isGone).filter((element) => is(element) && isUsed(element));

export function fieldsOf(root: HTMLElement): Field[] {
  const names = naming(root);
  return controls(root, isField).map((element) => fieldOf(element, names));
}

export function buttonsOf(root: HTMLElement): Button[] {
  const names = naming(root);
  return controls(root, isButton).map((element) => buttonOf(element, names));
}

const isSubmit = (element: HTMLElement): boolean => (tagOf(element) === 'button'
  ? !['button', 'reset'].includes(element.getAttribute('type')?.trim().toLowerCase() ?? '')
  : tagOf(element) === 'input' && ['submit', 'image'].includes(inputType(element)));

const WEBMCP = ['toolname', 'tooldescription', 'toolautosubmit'];

/** The forms that WebMCP's attributes offer as tools, each with the controls that it owns. */
export function toolForms(root: HTMLElement): ToolForm[] {
  const found = elements(root, isGone);
  const owner = new Map<HTMLElement, HTMLElement>();
  const forms: HTMLElement[] = [];
  for (const element of found) {
    // a browser drops a form inside a form, so only outermost ones are walked
    if (tagOf(element) !== 'form' || owner.has(element)) continue;
    forms.push(element);
    for (const under of elements(element, isGone)) owner.set(under, element);
  }
  const byId = new Map(forms.flatMap((form) => {
    const id = form.getAttribute('id');
    return id ? [[id, form] as const] : [];
  }));
  const tools = new Map<HTMLElement, ToolForm>();
  for (const form of forms) {
    if (!WEBMCP.some((attribute) => form.hasAttribute(attribute))) continue;
    tools.set(form, {
      form,
      tool: oneLine(form.getAttribute('toolname') ?? ''),
      description: oneLine(form.getAttribute('tooldescription') ?? ''),
      fields: [],
      submits: [],
    });
  }
  if (tools.size === 0) return [];
  const names = naming(root);
  for (const element of found) {
    if (!isUsed(element) || !(isField(element) || isSubmit(element))) continue;
    const named = element.getAttribute('form');
    const form = named === undefined ? owner.get(element) : byId.get(named);
    const tool = form === undefined ? undefined : tools.get(form);
    if (tool === undefined) continue;
    if (isField(element)) tool.fields.push(fieldOf(element, names));
    else tool.submits.push(buttonOf(element, names).name);
  }
  return [...tools.values()];
}

/** The words of a name such as `billingAddress1` or `zip_code`, in lower case. */
export const wordsIn = (name: string): string[] => name
  .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
  .toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
