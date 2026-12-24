/**
 * The PDF text layer, pure part: words measured on a rendered page
 * (dom/measure.ts) joined into the lines they sit on. A PDF draws each line
 * as an invisible, selectable run over the page's picture, so text can be
 * searched and copied.
 *
 * Coordinates are whatever the words were measured in (slide px, document
 * px); placing lines on a PDF page is up to each editor.
 */

/** The way turned or vertical text reads: up the page or down it. */
export type Turn = 'up' | 'down';

/** Where a piece of text belongs in a tagged document. */
export interface TextTags {
  /** The block holding it, numbered through the document. */
  block?: number;
  /** Which item of a list block. */
  item?: number;
  /** The link it is part of. */
  link?: number;
  turn?: Turn;
  /** The figure it follows inside its block. */
  after?: number;
}

/** One word as drawn. */
export interface Word extends TextTags {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Font size, px. */
  size: number;
  /** A space follows it in the source. */
  space: boolean;
}

/** A line of words. */
export interface TextLine extends TextTags {
  text: string;
  /** Left edge; of turned text, the x its baseline starts at. */
  x: number;
  /** Top of the line box (its first word's top). */
  top: number;
  /** Bottom of the line box (its lowest word's bottom). */
  bottom: number;
  /** Baseline, from the top. */
  baseline: number;
  /** Font size (the largest of its words). */
  size: number;
  /** Drawn length along the reading direction. */
  width: number;
}

/** A link's clickable area. */
export interface LinkArea {
  /** Set in a tagged document: which link element the area belongs to. */
  id?: number;
  /** What the link says. */
  title?: string;
  href: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Half the glyph box of the text layer's font above its baseline, less half below it, per unit of size. */
const BASELINE_FROM_MIDDLE = 0.2555;

/** A word measured along its reading direction and across it. */
function reading(word: Word): { start: number; end: number; cross: number } {
  if (word.turn === 'up') return { start: -word.bottom, end: -word.top, cross: word.left };
  if (word.turn === 'down') return { start: word.top, end: word.bottom, cross: -word.right };
  return { start: word.left, end: word.right, cross: word.top };
}

const sameTags = (a: TextTags, b: TextTags): boolean => a.block === b.block && a.item === b.item && a.link === b.link && a.turn === b.turn && a.after === b.after;

const tagsOf = ({ block, item, link, turn, after }: TextTags): TextTags => ({
  ...(after === undefined ? {} : { after }),
  ...(block === undefined ? {} : { block }),
  ...(item === undefined ? {} : { item }),
  ...(link === undefined ? {} : { link }),
  ...(turn === undefined ? {} : { turn }),
});

/**
 * Joins words in reading order into the lines they sit on. A word continues
 * the current line when its top is within half its font size of the line's
 * top and it starts at most 0.3 em before, and less than 2.5 em after, the
 * line's right edge; a space goes between when the source has one or the
 * gap is wider than 0.15 em. Turned text is joined the same way along its
 * reading direction, and words with different tags are never joined. Empty
 * words are skipped.
 */
export function groupLines(words: Iterable<Word>): TextLine[] {
  interface Open {
    first: Word;
    text: string;
    start: number;
    end: number;
    cross: number;
    top: number;
    bottom: number;
    size: number;
    space: boolean;
  }
  const lines: TextLine[] = [];
  let current: Open | null = null;
  const flush = (): void => {
    if (!current) return;
    const { first, text, start, end, size } = current;
    let x = first.left;
    let top = current.top;
    let baseline = first.bottom - (first.bottom - first.top) * 0.2;
    if (first.turn) {
      const up = first.turn === 'up';
      x = (first.left + first.right) / 2 + (up ? size : -size) * BASELINE_FROM_MIDDLE;
      top = up ? -end : start;
      baseline = up ? first.bottom : first.top;
    }
    const bottom = first.turn ? (first.turn === 'up' ? -start : end) : current.bottom;
    lines.push({ text, x, top, bottom, baseline, size, width: end - start, ...tagsOf(first) });
    current = null;
  };
  for (const word of words) {
    if (!word.text) continue;
    const at = reading(word);
    const line = current as Open | null;
    if (line && sameTags(line.first, word) && Math.abs(at.cross - line.cross) < word.size * 0.5 && at.start >= line.end - word.size * 0.3 && at.start - line.end < word.size * 2.5) {
      const gap = at.start - line.end > word.size * 0.15;
      line.text += (line.space || gap ? ' ' : '') + word.text;
      line.end = Math.max(line.end, at.end);
      line.bottom = Math.max(line.bottom, word.bottom);
      line.space = word.space;
      line.size = Math.max(line.size, word.size);
      continue;
    }
    flush();
    current = { first: word, text: word.text, start: at.start, end: at.end, cross: at.cross, top: word.top, bottom: word.bottom, size: word.size, space: word.space };
  }
  flush();
  return lines;
}

/**
 * Whether text reads up or down the page, from where its first and last characters landed: they
 * are apart mostly vertically, by more than half a character's height. Right-to-left text is never
 * taken for turned, since its characters do not land in order.
 */
export function turnOf(text: string, first: { left: number; right: number; top: number; bottom: number }, last: { left: number; right: number; top: number; bottom: number }): Turn | undefined {
  if (/[\p{Script_Extensions=Hebrew}\p{Script_Extensions=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Samaritan}\p{Script=Mandaic}]/u.test(text)) return undefined;
  const dx = (last.left + last.right - first.left - first.right) / 2;
  const dy = (last.top + last.bottom - first.top - first.bottom) / 2;
  if (Math.abs(dy) <= 8 * Math.abs(dx) || 2 * Math.abs(dy) <= first.bottom - first.top) return undefined;
  return dy > 0 ? 'down' : 'up';
}

/** True for a web link a PDF keeps: http, https or mailto. */
export function isWebLink(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href);
}
