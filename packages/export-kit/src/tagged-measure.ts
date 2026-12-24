/**
 * A rendered document measured for a tagged PDF: its words, links and pictures, each with the
 * block of the document it belongs to (heading, paragraph, list item, figure), in reading order
 * through shadow roots and slots. Coordinates are client px of an unscrolled frame.
 */

import { wordsOfText } from './measure.ts';
import type { PdfBlockRole, TaggedBlock } from './pdf-text.ts';
import { isWebLink, turnOf, type LinkArea, type Turn, type Word } from './text-layer.ts';

export interface TaggedDocument {
  words: Word[];
  blocks: TaggedBlock[];
  links: LinkArea[];
  /** The numbers the next document starts from. */
  nextBlock: number;
  nextLink: number;
}

export interface TaggedOptions {
  /** The first block and link numbers, so the documents of one PDF do not share any. */
  firstBlock: number;
  firstLink: number;
  /** The alternate text of an image nothing names (outside a link). */
  unnamedImage: string;
}

const NO_TEXT = /^(script|style|template|noscript|textarea|title|iframe)$/i;
const HEADING_TAG = /^h([1-6])$/;
const NAME_LIMIT = 2000;
const ALT_LIMIT = 1000;

/** Where the walk is: what encloses the node at hand. */
interface Scope {
  heading?: { element: Element; level: number };
  list?: Element;
  item?: Element;
  /** The nearest element laid out as a box of its own. */
  container: Element;
  link?: number;
  /** Inside something hidden from assistive technology, or drawn as one picture. */
  artifact: boolean;
  hidden: boolean;
}

const roleOf = (element: Element): string => (element.getAttribute('role') ?? '').trim().split(/\s+/)[0]!.toLowerCase();

function headingLevel(element: Element): number | undefined {
  const tag = HEADING_TAG.exec(element.localName)?.[1];
  if (!tag && roleOf(element) !== 'heading') return undefined;
  const level = parseInt(element.getAttribute('aria-level') ?? '', 10);
  return Math.min(6, Math.max(1, level || Number(tag ?? 2)));
}

/** The child nodes as laid out: a shadow root in place of the children, what is assigned in place of a slot. */
function composedChildren(element: Element): Node[] {
  if (element.shadowRoot) return Array.from(element.shadowRoot.childNodes);
  if (element.localName === 'slot') {
    const assigned = (element as HTMLSlotElement).assignedNodes();
    if (assigned.length) return assigned;
  }
  return Array.from(element.childNodes);
}

/** The name of a picture: its labels, its alt text, its title, in that order. */
function pictureName(element: Element): string {
  const root = element.getRootNode() as Document | ShadowRoot;
  const labelled = (element.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => root.getElementById(id)?.textContent?.trim() ?? '')
    .filter(Boolean)
    .join(' ')
    .slice(0, NAME_LIMIT);
  const image = element.localName === 'img';
  const names = [
    labelled,
    // An image the renderer labelled itself has no name of its own.
    image && element.hasAttribute('data-dc-no-alt') ? '' : element.getAttribute('aria-label'),
    image ? element.getAttribute('alt') : Array.from(element.children).find((child) => child.localName === 'title')?.textContent,
    element.getAttribute('title'),
  ];
  return (names.map((name) => name?.trim() ?? '').find(Boolean) ?? '').slice(0, ALT_LIMIT);
}

export function measureTagged(body: Element, options: TaggedOptions): TaggedDocument {
  const doc = body.ownerDocument;
  const view = doc.defaultView!;
  const range = doc.createRange();
  const words: Word[] = [];
  const blocks: TaggedBlock[] = [];
  const links: LinkArea[] = [];
  let nextBlock = options.firstBlock;
  let nextLink = options.firstLink;
  /** The block text last went into: the same source going on extends it. */
  let open: { key: Element; block: TaggedBlock } | null = null;
  let artifact: TaggedBlock | undefined;
  const items = new Map<number, Map<Element, number>>();
  /** The last figure inside each block: the text after it is read after it. */
  const figures = new Map<number, number>();

  const add = (role: PdfBlockRole, more: Partial<TaggedBlock> = {}): TaggedBlock => {
    const block: TaggedBlock = { id: nextBlock++, role, ...more };
    blocks.push(block);
    return block;
  };

  /** The block (and list item) the content of this scope goes into. */
  const blockFor = (scope: Scope): { block: number; item?: number } => {
    // Decoration does not break the paragraph around it.
    if (scope.artifact) return { block: (artifact ??= add('Artifact')).id };
    const listItem = !scope.heading && scope.list && scope.item;
    const key = scope.heading?.element ?? (listItem ? scope.list! : scope.container);
    if (open?.key !== key) {
      const role: PdfBlockRole = scope.heading ? (`H${scope.heading.level}` as PdfBlockRole) : listItem ? 'L' : 'P';
      open = { key, block: add(role) };
    }
    if (!listItem) return { block: open.block.id };
    let places = items.get(open.block.id);
    if (!places) items.set(open.block.id, (places = new Map()));
    let item = places.get(scope.item!);
    if (item === undefined) places.set(scope.item!, (item = places.size));
    return { block: open.block.id, item };
  };

  const text = (node: Text, scope: Scope, style: CSSStyleDeclaration): void => {
    const value = node.nodeValue ?? '';
    const trimmed = value.trim();
    if (!trimmed) return;
    const size = parseFloat(style.fontSize) || 16;
    const turn = turnIn(node, range);
    let found = wordsOfText(node, range, { size, upper: style.textTransform === 'uppercase' }, 'extent', turn !== undefined);
    if (!found.length) return;
    if (turn) found = found.map((word) => ({ ...word, size: Math.min(size, word.right - word.left), turn }));
    const block = blockFor(scope);
    const after = figures.get(block.block);
    const at = after === undefined ? block : { ...block, after };
    for (const word of found) words.push({ ...word, ...at, ...(scope.link === undefined ? {} : { link: scope.link }) });
  };

  const picture = (element: Element, scope: Scope): void => {
    const image = element.localName === 'img';
    const role = roleOf(element);
    if ((image && element.getAttribute('alt') === '') || role === 'presentation' || role === 'none') return;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0.01 || rect.height <= 0.01) return;
    const name = pictureName(element);
    const alt = name || (image && scope.link === undefined ? options.unnamedImage : '');
    // A picture inside a paragraph, heading or list item belongs to it rather than breaking it.
    const inside = open && (open.key === scope.heading?.element || open.key === scope.container || (scope.item !== undefined && open.key === scope.list));
    const parent = inside || scope.heading || (scope.list && scope.item) ? blockFor(scope) : undefined;
    if (!parent) open = null;
    const figure = add('Figure', {
      box: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
      ...(alt ? { alt } : {}),
      ...(parent ? { parent } : {}),
      ...(scope.link === undefined ? {} : { link: scope.link }),
    });
    if (parent) figures.set(parent.block, figure.id);
  };

  const enter = (element: Element, scope: Scope): void => {
    if (NO_TEXT.test(element.localName)) return;
    const style = view.getComputedStyle(element);
    if (style.display === 'none' || style.opacity === '0') return;
    const next: Scope = { ...scope, hidden: style.visibility === 'hidden' };
    const role = roleOf(element);
    const hiddenFromReaders = element.getAttribute('aria-hidden') === 'true';
    const inline = (style.display === 'inline' || style.display === 'contents') && !(element.localName === 'text' && element.namespaceURI === 'http://www.w3.org/2000/svg');
    if (!inline) next.container = element;
    if (element.localName === 'a') {
      const href = element.getAttribute('href') ?? '';
      if (isWebLink(href) && !next.hidden) {
        const id = nextLink++;
        next.link = id;
        const title = (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, ALT_LIMIT);
        for (const rect of Array.from(element.getClientRects())) {
          if (rect.width > 0 && rect.height > 0) links.push({ id, href, x: rect.left, y: rect.top, w: rect.width, h: rect.height, ...(title ? { title } : {}) });
        }
      }
    }
    if (hiddenFromReaders) next.artifact = true;
    else if (!next.artifact) {
      if (element.localName === 'img' || role === 'img') {
        if (!next.hidden) picture(element, next);
        next.artifact = true;
      }
      const level = headingLevel(element);
      if (level !== undefined) next.heading = { element, level };
      if (/^(ul|ol|menu)$/.test(element.localName) || role === 'list') {
        next.list ??= element;
        delete next.item;
      } else if (next.list && (element.localName === 'li' || role === 'listitem')) next.item = element;
    }
    for (const child of composedChildren(element)) {
      if (child.nodeType === 1) enter(child as Element, next);
      else if (child.nodeType === 3 && !next.hidden) text(child as Text, next, style);
    }
  };

  enter(body, { container: body, artifact: false, hidden: false });
  return { words, blocks, links, nextBlock, nextLink };
}

const isDrawn = (rect: DOMRect): boolean => rect.width > 0.01 && rect.height > 0.01;

/**
 * Whether a text node reads up or down the page, by the ends of its first line: a narrow column of level lines is
 * taller than it is wide too.
 */
export function turnIn(node: Text, range: Range): Turn | undefined {
  const value = node.nodeValue ?? '';
  const between = (from: number, to: number): Range => {
    range.setStart(node, from);
    range.setEnd(node, to);
    return range;
  };
  const linesTo = (to: number): number => Array.from(between(start, to).getClientRects()).filter(isDrawn).length;
  const start = value.length - value.trimStart().length;
  const end = value.trimEnd().length;
  const line = Array.from(between(start, end).getClientRects()).find(isDrawn);
  if (!line || line.height <= line.width) return undefined;

  let lineEnd = end;
  if (linesTo(end) > 1) {
    let past = end;
    lineEnd = start;
    while (past - lineEnd > 1) {
      const middle = (past + lineEnd) >> 1;
      if (linesTo(middle) > 1) past = middle;
      else lineEnd = middle;
    }
  }
  let first: DOMRect | undefined;
  for (let at = start; at < lineEnd && !first; ) {
    const length = value.codePointAt(at)! > 0xffff ? 2 : 1;
    const rect = between(at, at + length).getBoundingClientRect();
    if (isDrawn(rect)) first = rect;
    at += length;
  }
  let last: DOMRect | undefined;
  for (let at = lineEnd; at > start && !last; ) {
    const length = at - 2 >= start && value.codePointAt(at - 2)! > 0xffff ? 2 : 1;
    const rect = between(at - length, at).getBoundingClientRect();
    if (isDrawn(rect)) last = rect;
    at -= length;
  }
  return first && last && turnOf(value, first, last);
}
