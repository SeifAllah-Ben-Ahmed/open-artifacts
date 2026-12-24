/**
 * How tall a note's or a text's words are at a width the item does not have
 * yet. An item on the board is laid out at that width for a moment; one that
 * is not drawn is estimated.
 */

import { TEXT_LINE_HEIGHT, estimateNoteHeight, estimateTextBlockSize, type NoteElement, type TextElement } from '@openartifactsai/whiteboard-core';

/** The height of the words in a box `width` wide, board units (a text is at least a line tall). */
export function wordsHeight(element: NoteElement | TextElement, width: number): number {
  const drawn = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>(`.wb-surface [data-wb-id="${CSS.escape(element.id)}"]`);
  if (element.type === 'text') {
    const height = drawn ? heightAs(drawn, drawn, { width: `${width}px`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }) : 0;
    return height || Math.max(TEXT_LINE_HEIGHT, estimateTextBlockSize(element.text, element.size, width).h);
  }
  const paper = drawn?.querySelector<HTMLElement>('.wb-note-paper');
  const height = drawn && paper ? heightAs(drawn, paper, { width: `${width}px` }) : 0;
  return height || estimateNoteHeight({ ...element, w: width });
}

/** How tall `words` gets with `styles` on `box` and no height of its own; both are left as they were. */
function heightAs(box: HTMLElement, words: HTMLElement, styles: Partial<CSSStyleDeclaration>): number {
  const [boxWas, wordsWas] = [box.style.cssText, words.style.cssText];
  Object.assign(box.style, styles);
  words.style.minHeight = '0';
  const height = words.offsetHeight;
  words.style.cssText = wordsWas;
  box.style.cssText = boxWas;
  return height;
}
