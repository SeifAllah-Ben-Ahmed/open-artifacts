/** What a picture keeps and loses when another takes its place. */

import { parseColor } from '@openartifactsai/dc';
import type { CanvasNote, NoteCss } from '@openartifactsai/design-core';

const GENERIC = new Set(['pasted image', 'dropped image', 'image']);
export const ALT_MAX = 500;

/** Alternative text worth keeping: `undefined` when empty or a stock name. */
export function cleanAlt(alt: string | undefined): string | undefined {
  // Control characters count as space.
  const text = alt?.split(/[\p{Cc}\s]+/u).filter(Boolean).join(' ').slice(0, ALT_MAX);
  // Braces would be read as a value to fill in, and `<` as markup.
  return text && !GENERIC.has(text.toLowerCase()) && !/[{}<]/.test(text) ? text : undefined;
}

/** The alternative text a pasted file's name gives. */
export const altFromName = (name: string): string | undefined => cleanAlt(name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '));

const UNSEEN = new Set(['none', '0', '0px']);

/** A value that paints something: not an empty keyword, a zero width or a fully clear color. */
function visible(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return !UNSEEN.has(lower) && parseColor(lower)?.[3] !== 0;
}

const FRAMING = ['radius', 'box-shadow', 'background'];

/**
 * A canvas picture's style around a new picture: a fitting made for the old one gives way, so the new one covers a
 * frame that shows (corners, shadow, fill, border) and is contained in a bare one. A written fit on an uncropped
 * picture stays.
 */
export function refitCss(note: CanvasNote): NoteCss | undefined {
  const css = note.css ?? {};
  if (note.crop === undefined && (css['object-fit'] ?? 'fill') !== 'fill') return note.css;
  const shows = (matches: (property: string) => boolean) => Object.entries(css).some(([property, value]) => matches(property) && visible(String(value)));
  const bordered = shows((property) => /border.*width/.test(property)) && shows((property) => property.includes('border-style')) && visible(css['border-color'] ?? 'currentcolor');
  const framed = bordered || shows((property) => FRAMING.some((part) => property.includes(part)));
  return { ...css, 'object-fit': framed ? 'cover' : 'contain' };
}
