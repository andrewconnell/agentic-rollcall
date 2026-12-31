// A control that a screen reader is told to leave out, but that the keyboard
// still reaches.
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, pageHtml, roleOf, tagOf, type Check } from '../own/check.ts';

const FIELDS = new Set(['button', 'select', 'textarea', 'input']);
// declarations, without white space, that take an element and its focus away
const UNSHOWN = /^(display:none|visibility:hidden)(!important)?$/;

const ariaHidden = (element: HTMLElement): boolean =>
  element.getAttribute('aria-hidden')?.toLowerCase() === 'true';

// how a site hides a dialog of its own making while it is closed
const closedDialog = (element: HTMLElement): boolean => ariaHidden(element)
  && (['dialog', 'alertdialog'].includes(roleOf(element)) || element.hasAttribute('aria-modal'));

// true for an element that cannot take focus, with all under it
const outOfReach = (element: HTMLElement): boolean =>
  element.hasAttribute('hidden') || element.hasAttribute('inert')
  // a browser shows a dialog only once it is open
  || (tagOf(element) === 'dialog' && !element.hasAttribute('open')) || closedDialog(element)
  || (element.getAttribute('style') ?? '').toLowerCase().replace(/\s+/g, '').split(';')
    .some((declaration) => UNSHOWN.test(declaration));

// `disabled` says that a <fieldset disabled> is around the element
function takesFocus(element: HTMLElement, disabled: boolean): boolean {
  const tag = tagOf(element);
  if (FIELDS.has(tag) && (disabled || element.hasAttribute('disabled'))) return false;
  if (tag === 'input' && element.getAttribute('type')?.trim().toLowerCase() === 'hidden') return false;
  const index = Number.parseInt(element.getAttribute('tabindex') ?? '', 10);   // NaN for none
  if (index < 0) return false;
  if (index >= 0 || FIELDS.has(tag) || tag === 'summary' || tag === 'iframe') return true;
  if (tag === 'a' || tag === 'area') return element.hasAttribute('href');
  if ((tag === 'audio' || tag === 'video') && element.hasAttribute('controls')) return true;
  const editable = element.getAttribute('contenteditable');
  return editable !== undefined && editable.toLowerCase() !== 'false';
}

function named(element: HTMLElement): string {
  const name = ['href', 'id', 'name'].find((each) => element.getAttribute(each) !== undefined);
  return `<${cut(tagOf(element))}${name === undefined ? '' : ` ${name}="${cut(element.getAttribute(name)!)}"`}>`;
}

export const ariaHiddenUse: Check = {
  rule: 'aria-hidden-use',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const whole = elements(root).find((element) => ['html', 'body'].includes(tagOf(element)) && ariaHidden(element));
    if (whole !== undefined) {
      return { status: 'fail', message: `<${tagOf(whole)}> has aria-hidden="true", which hides the whole page` };
    }
    // What is around an element, marked on each child: a parent comes before
    // its children.
    const hidden = new Set<HTMLElement>();
    const disabled = new Set<HTMLElement>();
    let count = 0;
    let first = '';
    for (const element of elements(root, outOfReach)) {
      const under = hidden.has(element) || ariaHidden(element);
      const off = disabled.has(element) || (tagOf(element) === 'fieldset' && element.hasAttribute('disabled'));
      for (const child of element.childNodes) {
        if (under) hidden.add(child as HTMLElement);
        if (off) disabled.add(child as HTMLElement);
      }
      if (under && takesFocus(element, off)) {
        if (count === 0) first = named(element);
        count += 1;
      }
    }
    if (count === 0) return { status: 'pass', message: 'no element that can take focus is under aria-hidden="true"' };
    return {
      status: 'warn',
      message: count === 1
        ? `1 element that can take focus is, or is under, aria-hidden="true": ${first}`
        : `${count} elements that can take focus are, or are under, aria-hidden="true", the first ${first}`,
    };
  },
};
