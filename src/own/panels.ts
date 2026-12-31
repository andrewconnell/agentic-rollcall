// The panels of tabs and accordions, as the generators of documentation write
// them.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { cut, isUnshown, roleOf, tagOf, wordsOf } from './check.ts';
import { textOf } from './labels.ts';

export interface Panel { label: string; element: HTMLElement }          // '' when no label is found
export interface PanelGroup { kind: 'tabs' | 'accordion'; panels: Panel[] }

// the same markup makes menus in these
const MENUS = new Set(['nav', 'header', 'footer', 'aside']);
// their content is not part of the page
const UNJUDGED = new Set(['template', 'noscript']);

interface List { tabs: HTMLElement[] }
interface Found { kind: PanelGroup['kind']; elements: HTMLElement[]; list: List | undefined }   // `list`: the one before

interface Walk {
  groups: Found[];
  byId: Map<string, HTMLElement>;
  controls: Map<string, HTMLElement>;          // the tab that names a panel's id
  listOf: Map<HTMLElement, List>;              // the tab list of a tab
}

const childElements = (element: HTMLElement): HTMLElement[] =>
  element.childNodes.filter((node) => !(node instanceof TextNode)) as HTMLElement[];

const hasClass = (element: HTMLElement, name: string): boolean => wordsOf(element, 'class').includes(name);

// a slide of a carousel is written like a tab panel, and names no variant
const isSlide = (element: HTMLElement): boolean =>
  element.getAttribute('aria-roledescription')?.toLowerCase() === 'slide';

const isTabPanel = (element: HTMLElement): boolean => roleOf(element) === 'tabpanel'
  || hasClass(element, 'tabbed-block') || hasClass(element, 'sd-tab-content');

function noteTab(walk: Walk, tab: HTMLElement, list: List | undefined): void {
  for (const id of wordsOf(tab, 'aria-controls')) walk.controls.set(id, tab);
  if (list === undefined) return;
  list.tabs.push(tab);
  walk.listOf.set(tab, list);
}

// One pass over the page. Tabs and ids are read everywhere, panels only outside menus, hidden blocks and panels.
function walkPage(root: HTMLElement): Walk {
  const walk: Walk = { groups: [], byId: new Map(), controls: new Map(), listOf: new Map() };
  const tabsBy = new Map<object, Found>();        // by their tab list, or else by their parent
  const accordions = new Map<HTMLElement, Found>();
  const accordion = new Set<HTMLElement>();       // the details that are panels of one
  let lastList: List | undefined;

  const join = (map: Map<object, Found>, key: object, kind: Found['kind'], element: HTMLElement): void => {
    let group = map.get(key);
    if (group === undefined) {
      group = { kind, elements: [], list: lastList };
      map.set(key, group);
      walk.groups.push(group);
    }
    group.elements.push(element);
  };
  // the list of the tab that a panel names, or that names it
  const listFor = (panel: HTMLElement): List | undefined => {
    const id = panel.getAttribute('id');
    const tab = (id === undefined ? undefined : walk.controls.get(id))
      ?? walk.byId.get(wordsOf(panel, 'aria-labelledby')[0] ?? '');
    return tab === undefined ? undefined : walk.listOf.get(tab);
  };

  // a stack of its own: a hostile page can nest deeper than a call stack
  const left: Array<{ element: HTMLElement; list: List | undefined; out: boolean }> =
    [{ element: root, list: undefined, out: false }];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const { element } = next;
    let { list, out } = next;
    const id = element.getAttribute('id');
    if (id !== undefined && !walk.byId.has(id)) walk.byId.set(id, element);
    const role = roleOf(element);
    if (role === 'tablist') {
      list = { tabs: [] };
      lastList = list;
    }
    if (role === 'tab') noteTab(walk, element, list);
    if (!out) {
      const parent = element.parentNode as HTMLElement;
      if (accordion.has(element)) {
        join(accordions, parent, 'accordion', element);
        out = true;
      } else if (element !== root && isTabPanel(element)) {
        if (!isSlide(element)) join(tabsBy, listFor(element) ?? parent, 'tabs', element);
        out = true;
      } else {
        out = MENUS.has(tagOf(element)) || (element !== root && isUnshown(element));
      }
    }
    const children = childElements(element);
    if (!out) {
      const details = children.filter((child) => tagOf(child) === 'details');
      if (details.length > 1) for (const each of details) accordion.add(each);
    }
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const child = children[index]!;
      if (!UNJUDGED.has(tagOf(child))) left.push({ element: child, list, out });
    }
  }
  return walk;
}

type LabelFor = (panel: HTMLElement, index: number) => HTMLElement | undefined;

/** A function of an element that runs once for each. */
function once<T>(make: (element: HTMLElement) => T): (element: HTMLElement) => T {
  const made = new Map<HTMLElement, T>();
  return (element) => {
    const value = made.has(element) ? made.get(element)! : make(element);
    made.set(element, value);
    return value;
  };
}

// Finds the labels that stand beside panels, for the two generators that write them so. Many groups can share the
// element that holds their labels, so each is read once.
function besideReader(): (first: HTMLElement) => LabelFor {
  // MkDocs Material: a row of labels beside what holds the panels, in the order of the panels
  const rowIn = once((holder) => {
    const row = childElements(holder).find((each) => hasClass(each, 'tabbed-labels'));
    return row === undefined ? [] : childElements(row);
  });
  // sphinx-design: each label before its panel
  const labelsIn = once((parent) => {
    const found = new Map<HTMLElement, HTMLElement>();
    let label: HTMLElement | undefined;
    for (const child of childElements(parent)) {
      if (tagOf(child) === 'label') label = child;
      else if (label !== undefined) found.set(child, label);
    }
    return found;
  });
  return (first) => {
    const parent = first.parentNode!;
    if (hasClass(first, 'tabbed-block')) {
      const row = rowIn(parent.parentNode ?? parent);
      return (_, index) => row[index];
    }
    if (!hasClass(first, 'sd-tab-content')) return () => undefined;
    const labels = labelsIn(parent);
    return (panel) => labels.get(panel);
  };
}

// The text of a tab or another label: a tab can name many panels, and one left open holds the next, whose text is
// not its own.
const labelReader = (): (element: HTMLElement | undefined) => string => {
  const read = once((element) => cut(textOf(element, { ends: (inner) => roleOf(inner) === 'tab' })));
  return (element) => (element === undefined ? '' : read(element));
};

function labelled(
  walk: Walk, { kind, elements, list }: Found, textFor: ReturnType<typeof labelReader>, besideOf: ReturnType<typeof besideReader>,
): Panel[] {
  if (kind === 'accordion') {
    return elements.map((element) => (
      { element, label: textFor(childElements(element).find((each) => tagOf(each) === 'summary')) }
    ));
  }
  const beside = besideOf(elements[0]!);
  return elements.map((element, index) => {
    const named = walk.byId.get(wordsOf(element, 'aria-labelledby')[0] ?? '');
    const label = textFor(walk.controls.get(element.getAttribute('id') ?? ''))
      || textFor(named !== undefined && roleOf(named) === 'tab' ? named : undefined)
      || textFor(beside(element, index))
      || textFor(list?.tabs.length === elements.length ? list.tabs[index] : undefined);
    return { element, label };
  });
}

/** The outermost groups of tabs and accordions under `root`, in document order. Hidden panels are kept. */
export function panelGroups(root: HTMLElement): PanelGroup[] {
  const walk = walkPage(root);
  const textFor = labelReader();
  const besideOf = besideReader();
  return walk.groups.map((group) => ({ kind: group.kind, panels: labelled(walk, group, textFor, besideOf) }));
}
