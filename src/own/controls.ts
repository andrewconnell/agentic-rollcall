// The form fields, buttons and WebMCP forms of a page, with the names that they
// have for accessibility software.
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, isUnshown, oneLine, roleOf, tagOf, wordsOf } from './check.ts';
import { labelReader, textOf, titled } from './labels.ts';

export interface Field {
  element: HTMLElement;
  type: string;
  name: string;
  label: string;               // its accessible name without the placeholder, '' for none
  placeholder: string;
  unsure: boolean;             // a style sheet may hide it from everyone
  scripted: boolean;           // it has no name, but the page tells a script to give it one
}
export interface Button { element: HTMLElement; name: string; unsure: boolean; scripted: boolean }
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
// parts of a class of the control itself that make it unsure
const UNSURE = /hidden|d-none|invisible|sr-only|visually|honeypot|hp-|captcha/i;
// whole classes that hide an element with all in it: of the usual frameworks, and of fields that only a robot fills
const HIDES = /^(?:(?:is-|u-|js-)?(?:hidden|hide)|d-none|invisible|sr-only|visually-?hidden|screen-reader-text|hp(?:[-_]field)?|(?:.*[-_])?honeypot(?:[-_].*)?)$/i;
// one that shows it again on some screens, such as `md:block` and `d-md-flex`
const SHOWS = /^(?:[\w-]+:|d-(?:sm|md|lg|xl|xxl)-)(?:block|flex|grid|table|contents|inline.*|visible|not-sr-only)$/i;
// attributes by which the usual frameworks set a name, in lower case: on the element, and as its text
const NAMING = /^(?:(?::|v-bind:|x-bind:|bind:|ng-attr-)|\[(?:attr\.)?)(?:aria-label|aria-labelledby|title)\]?$/;
const WRITING = /^(?:[vx]-(?:text|html)|ng-bind.*|data-bind|data-i18n.*|data-l10n-id|(?::|v-bind:|x-bind:)(?:value|alt)|\[(?:innertext|innerhtml|textcontent|value|alt)\])$/;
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

// Which of the elements a class hides, or may hide, by itself or through one around it: in one pass,
// as each comes after the one that holds it. A form, or what is around it, can be one that a click
// shows, so a class there only makes the controls in it unsure.
type Seen = ReadonlyMap<HTMLElement, 'hidden' | 'unsure'>;
function hiddenByClass(all: HTMLElement[]): Seen {
  const found = new Map<HTMLElement, 'hidden' | 'unsure'>();
  for (const element of all) {
    // a class of the whole page hides it only until a style sheet or a script is there
    const classes = ['html', 'body'].includes(tagOf(element)) ? [] : wordsOf(element, 'class');
    const hides = classes.some((name) => HIDES.test(name));
    const above = found.get(element.parentNode!);
    const isForm = tagOf(element) === 'form';
    if ((hides && !isForm && !classes.some((name) => SHOWS.test(name))) || (above === 'hidden' && !isForm)) found.set(element, 'hidden');
    else if (hides || above !== undefined) found.set(element, 'unsure');
  }
  return found;
}

const isUnsure = (element: HTMLElement, seen: Seen): boolean =>
  seen.has(element) || UNSURE.test(element.getAttribute('class') ?? '');

const hasAttribute = (element: HTMLElement, pattern: RegExp): boolean =>
  Object.keys(element.rawAttributes).some((name) => pattern.test(name.toLowerCase()));

// whether a script writes a text into one of these elements, or names it, which then is a part of the name around it
const isWritten = (all: HTMLElement[]): boolean =>
  all.some((element) => hasAttribute(element, WRITING) || hasAttribute(element, NAMING));

const inputType = (element: HTMLElement): string => element.getAttribute('type')?.trim().toLowerCase() || 'text';

const typeOfControl = (element: HTMLElement): string =>
  (tagOf(element) === 'input' ? inputType(element) : tagOf(element));

const isField = (element: HTMLElement): boolean => (tagOf(element) === 'input'
  ? !NOT_FIELDS.has(inputType(element)) : ['select', 'textarea'].includes(tagOf(element)));

const isButton = (element: HTMLElement): boolean => tagOf(element) === 'button' || roleOf(element) === 'button'
  || (tagOf(element) === 'input' && BUTTON_TYPES.has(inputType(element)));

interface Naming {
  labelledBy(element: HTMLElement): string;
  labelled(element: HTMLElement): string;
  labelsOf(element: HTMLElement): HTMLElement[];      // the `<label>` elements that name it
  isWrittenLabel(label: HTMLElement): boolean;        // a script writes its text
}

// Reads the two names that another element gives a control. A label is read
// without the labels inside it, which tags left open make, so that each part of
// a page is read for one label only.
function naming(root: HTMLElement): Naming {
  const all = elements(root);
  // many fields can share one large label, so each is walked once
  const read = new Map<HTMLElement, string>();
  const written = new Map<HTMLElement, boolean>();
  const textOfLabel = (label: HTMLElement): string => {
    const text = read.get(label) ?? (cut(textOf(label, {
      skips: (element) => NOT_IN_A_LABEL.has(tagOf(element)) || (element !== label && tagOf(element) === 'label'),
    })) || titled(label));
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
  const labelsOf = (element: HTMLElement): HTMLElement[] => (isLabelable(element)
    ? [byFor.get(element.getAttribute('id') ?? ''), around.get(element)].filter((label) => label !== undefined) : []);
  return {
    labelledBy: labelReader(all),
    labelled: (element) => labelsOf(element).map(textOfLabel).find((text) => text !== '') ?? '',
    labelsOf,
    isWrittenLabel(label) {
      const known = written.get(label) ?? isWritten([label, ...elements(label, (under) => tagOf(under) === 'label' || isField(under))]);
      written.set(label, known);
      return known;
    },
  };
}

const TOGGLES = new Set(['checkbox', 'radio']);

function fieldOf(element: HTMLElement, { labelledBy, labelled, labelsOf, isWrittenLabel }: Naming, seen: Seen): Field {
  const type = typeOfControl(element);
  const label = labelledBy(element) || oneLine(element.getAttribute('aria-label') ?? '') || labelled(element) || titled(element);
  const labels = label === '' ? labelsOf(element) : [];
  return {
    element,
    type,
    name: element.getAttribute('name') ?? '',
    label,
    placeholder: oneLine(element.getAttribute('placeholder') ?? ''),
    // a menu without a script is a checkbox that no one sees, with an icon for its label
    unsure: isUnsure(element, seen) || (labels.length > 0 && TOGGLES.has(type)),
    // a value that a script binds is no name of a field
    scripted: label === '' && (hasAttribute(element, NAMING) || labels.some(isWrittenLabel)),
  };
}

// a button's text without the buttons inside it, so that each part of a page is
// read once however many tags are left open
const isOther = (button: HTMLElement) => (element: HTMLElement): boolean => isUnshown(element) || (element !== button
  && (tagOf(element) === 'button' || (tagOf(button) !== 'button' && roleOf(element) === 'button')));

function buttonOf(element: HTMLElement, { labelledBy, labelled }: Naming, seen: Seen): Button {
  const type = tagOf(element) === 'input' ? inputType(element) : '';
  // the browser names a submit or reset button that has no value attribute
  const own = type === 'image' ? element.getAttribute('alt')
    : BUTTON_TYPES.has(type) ? element.getAttribute('value') ?? NAMED_BY_BROWSER.get(type) : undefined;
  const name = labelledBy(element) || oneLine(element.getAttribute('aria-label') ?? '') || labelled(element)
    || textOf(element, { skips: isOther(element) }) || oneLine(own ?? '') || titled(element);
  return {
    element, name, unsure: isUnsure(element, seen),
    scripted: name === '' && isWritten([element, ...elements(element, isOther(element))]),
  };
}

// the controls of a kind that are judged, with what is known of all that is around them
function controls(root: HTMLElement, is: (element: HTMLElement) => boolean): { found: HTMLElement[]; seen: Seen } {
  const all = elements(root, isGone);
  const seen = hiddenByClass(all);
  return { found: all.filter((element) => is(element) && isUsed(element) && seen.get(element) !== 'hidden'), seen };
}

export function fieldsOf(root: HTMLElement): Field[] {
  const names = naming(root);
  const { found, seen } = controls(root, isField);
  return found.map((element) => fieldOf(element, names, seen));
}

export function buttonsOf(root: HTMLElement): Button[] {
  const names = naming(root);
  const { found, seen } = controls(root, isButton);
  return found.map((element) => buttonOf(element, names, seen));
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
  const seen = hiddenByClass(found);
  for (const element of found) {
    if (!isUsed(element) || seen.get(element) === 'hidden' || !(isField(element) || isSubmit(element))) continue;
    const named = element.getAttribute('form');
    const form = named === undefined ? owner.get(element) : byId.get(named);
    const tool = form === undefined ? undefined : tools.get(form);
    if (tool === undefined) continue;
    if (isField(element)) tool.fields.push(fieldOf(element, names, seen));
    else tool.submits.push(buttonOf(element, names, seen).name);
  }
  return [...tools.values()];
}

/** The words of a name such as `billingAddress1` or `zip_code`, in lower case. */
export const wordsIn = (name: string): string[] => name
  .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
  .toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
