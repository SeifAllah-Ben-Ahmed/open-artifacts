/**
 * Whether a font family renders on this computer: installed, or loaded by
 * the page. A family that does not render shows in a substitute face, so the
 * font picker leaves it out of "All fonts".
 */

/** CSS generic families and keywords, which always render. */
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'math', 'emoji', 'fangsong']);

/** Family names worth measuring: up to 40 Latin letters (accented too), digits, spaces, dashes. */
const NAME = /^[\d\p{Script=Latin}][\d\p{Script=Latin}\p{Mark} _-]{0,39}$/u;

/** Text whose width differs between most faces. */
const SAMPLE = 'mmmmmmmmmmlli';

/**
 * True when `name` measures differently from both the monospace and the serif
 * fallback: a missing family falls back to them and measures the same.
 * `measure(font)` returns the width of the sample in a CSS `font` shorthand.
 */
export function fontRenders(name: string, measure: (font: string) => number): boolean {
  const family = name.trim();
  if (GENERIC.has(family.toLowerCase())) return true;
  if (!NAME.test(family)) return false;
  return ['monospace', 'serif'].some((fallback) => measure(`100px "${family}", ${fallback}`) !== measure(`100px ${fallback}`));
}

/** Names the browser maps to a system face, so no one installs them. */
const SYSTEM_ALIASES = new Set(['-apple-system', 'blinkmacsystemfont']);

export const isSystemFamily = (name: string): boolean => {
  const key = name.trim().toLowerCase();
  return GENERIC.has(key) || SYSTEM_ALIASES.has(key);
};

/** Marks the hidden frame fonts are measured in. */
export const PROBE_ATTRIBUTE = 'data-font-probe';

/** What measuring needs of a canvas context. */
export interface Measurer {
  font: string;
  measureText(text: string): { width: number };
}

/** A canvas in a document of its own, so no face this page loads counts as installed. */
function probeContext(): Measurer | null {
  if (typeof document === 'undefined' || !document.body) return null;
  const frame = document.createElement('iframe');
  frame.setAttribute(PROBE_ATTRIBUTE, '');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(frame);
  return frame.contentDocument?.createElement('canvas').getContext('2d') ?? null;
}

/**
 * {@link fontRenders} measured with the context `makeContext` gives, which is
 * made once and kept. Answers are cached per family until `forget`. Without a
 * context only the generic families render.
 */
export function createFontProbe(makeContext: () => Measurer | null): { renders(name: string): boolean; forget(): void } {
  const cache = new Map<string, boolean>();
  let context: Measurer | null = null;
  return {
    renders(name) {
      const key = name.trim().toLowerCase();
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const ctx = (context ??= makeContext());
      if (!ctx) return GENERIC.has(key);
      const available = fontRenders(name, (font) => {
        ctx.font = font;
        return ctx.measureText(SAMPLE).width;
      });
      cache.set(key, available);
      return available;
    },
    forget: () => cache.clear(),
  };
}

const probe = createFontProbe(probeContext);
if (typeof document !== 'undefined') document.fonts?.addEventListener('loadingdone', probe.forget);

/** Whether this computer has the family. Outside a browser, only generic names. */
export const isFontAvailable = (name: string): boolean => probe.renders(name);

/** What to offer first in place of a missing font, by the generic family its text falls back to. */
const SUBSTITUTES: Record<string, readonly string[]> = {
  serif: ['Lora', 'Georgia'],
  'sans-serif': ['Inter', 'Arial'],
  monospace: ['Courier New'],
};

/**
 * The font preselected in place of a missing one: the one `previous`ly chosen
 * for it, else a usual face of its kind, else the first offered.
 */
export function substituteFont(offered: readonly string[], generic: string, previous?: string): string {
  return [previous, ...(SUBSTITUTES[generic] ?? [])].find((name) => name !== undefined && offered.includes(name)) ?? offered[0] ?? '';
}

/**
 * Fonts offered beyond those the design already uses. Only those that render
 * on this computer are listed: any other shows in a substitute face.
 */
export const ALL_FONTS: [string, string][] = [
  ['Inter', 'sans-serif'],
  ['Helvetica Neue', 'sans-serif'],
  ['Arial', 'sans-serif'],
  ['system-ui', ''],
  ['Roboto', 'sans-serif'],
  ['PingFang SC', 'sans-serif'],
  ['Noto Sans SC', 'sans-serif'],
  ['Noto Serif SC', 'serif'],
  ['Georgia', 'serif'],
  ['Times New Roman', 'serif'],
  ['Playfair Display', 'serif'],
  ['JetBrains Mono', 'monospace'],
  ['Menlo', 'monospace'],
];

/** A family as a stack: quoted when it has spaces, then the fallback. */
export const familyCss = (name: string, fallback: string): string => (fallback ? `${/\s/.test(name) ? `"${name}"` : name}, ${fallback}` : name);
