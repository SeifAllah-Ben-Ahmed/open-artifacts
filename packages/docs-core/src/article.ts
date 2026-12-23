/**
 * A doc, or one tab of it, as an article: HTML for a service or an editor that takes the text into one of its own (a
 * WeChat draft, a blog's editor). Those throw away a page's stylesheet, so every style is inline and short, there is no
 * `<style>`, `class`, `id`, `position` or script, and what they can't do (a link inside the doc, a table of contents'
 * links) is left as words. It stands on a white page whatever the doc's own page is, so the theme's colours are made
 * readable there.
 *
 * A picture is `<img src="oa-picture:p1">` and an entry of {@link Article.pictures}: whoever makes the article gives it
 * a file or an address. Charts, diagrams and SVG uploads come as SVG text and a cropped picture with its crop: those
 * have to be made into a bitmap first ({@link needsMaking}), as no such service takes an SVG.
 *
 * It runs in the type server and in the browser: no Node or DOM APIs.
 */
import { sha256Hex } from '@openartifactsai/live-store';
import { ARTICLE_PICTURE_SCHEME, type SendNote } from '@openartifactsai/protocol/send';
import { imageInfo, isVideoMime, type PictureCrop, validPictureSize } from './blobs.ts';
import { mediaLabel } from './chip-text.ts';
import { isContents } from './contents.ts';
import {
  columnWidths,
  type DocLanguage,
  embedOf,
  escapeAttr,
  escapeXml,
  exportMarkColors,
  ExportNotes,
  type ExportNote,
  type ExportSource,
  headingNumbersOf,
  headingOf,
  hexColor,
  imageAlignOf,
  imageOf,
  linkOf,
  noteEmbed,
  notePending,
  opensWithName,
  pictureOnlyAlign,
  plainText,
  type Segment,
  segmentsOf,
  SIZE_SHARE,
  spanOf,
  xmlSafe,
} from './export-source.ts';
import { footnotesForPrint, noteKeyOf } from './footnotes.ts';
import { hostedVideoOf, UNTITLED_VIDEO } from './hosted-video.ts';
import { type Atom, type Block, type Inline, isAtom, type Marks, walk } from './model.ts';
import { DEVICE_FONTS, type DocFont, fontKindOf, isDeviceFont, isDocFont, isFontSize, lightTextOn, luminanceOf, storedBlockStyle } from './styles.ts';
import { mixHex, resolveDocTheme, type ResolvedTheme, type ThemeStyleKey } from './theme.ts';

export interface ArticlePicture {
  /** `p1`, `p2`, …, as the HTML names it. The same picture used twice is one entry. */
  name: string;
  /** A fingerprint of what it shows, 32 hex digits: the same picture has the same one every time. */
  key: string;
  /** `video`: the still picture of a YouTube video, by its id. */
  source: { kind: 'blob'; ref: string } | { kind: 'svg'; svg: string } | { kind: 'video'; id: string };
  /** The part of it to show. */
  crop?: PictureCrop;
  /** The type of the source; what is made of it has its own. */
  mime: string;
  alt: string;
  /** Its own size in CSS pixels, the crop's when it has one; 0 when it is not known. */
  w: number;
  h: number;
}

export interface Article {
  title: string;
  /** The first words of the text, up to {@link DIGEST_MAX} characters. */
  digest: string;
  language: DocLanguage;
  html: string;
  /** How many characters a reader sees. */
  characters: number;
  pictures: ArticlePicture[];
  notes: SendNote[];
}

export interface ArticleRequest {
  /** `notes`: links leave the text for a numbered list at the end; `keep`: they stay. */
  links: 'notes' | 'keep';
  /** What the first heading may say besides the title to be the title over again: the doc's name, the tab's. */
  names?: readonly string[];
  /** Pictures that could not be made, by key: left out and counted. */
  without?: ReadonlySet<string>;
  /** Whether a YouTube video's still picture can be had; default: whether `source.still` has it. */
  hasStill?: (id: string) => boolean;
  /** Where a video kept in the doc can be watched; without it, its name alone is left. */
  videoAddress?: (ref: string) => string | undefined;
}

export const DIGEST_MAX = 120;

/** Whether a picture is a bitmap only once someone draws it: an SVG, or part of a picture. */
export const needsMaking = (picture: Pick<ArticlePicture, 'source' | 'crop'>): boolean => picture.source.kind === 'svg' || !!picture.crop;

/** The longest side of a picture made for an article, in pixels. */
export const MADE_PICTURE_MAX = 2560;
/** How many pixels an SVG gets for each of its own, up to {@link MADE_PICTURE_MAX}. */
export const MADE_PICTURE_SCALE = 2;

/** `html` with each picture's address in place of its name. */
export const placeArticlePictures = (html: string, addressOf: (name: string) => string): string =>
  html.replace(/<img src="oa-picture:(p\d+)"/g, (_, name: string) => `<img src="${escapeAttr(addressOf(name))}"`);

const utf8 = new TextEncoder();
const keyOf = (text: string): string => sha256Hex(utf8.encode(text)).slice(0, 32);

/** The key of an upload shown whole is its id, which is its bytes' own hash. */
function pictureKey(source: ArticlePicture['source'], ref: string | undefined, crop: PictureCrop | undefined): string {
  if (crop) return keyOf(`${(ref ?? '').replace(/^blob\//, '')} ${crop.x} ${crop.y} ${crop.w} ${crop.h}`);
  if (source.kind === 'svg') return keyOf(source.svg);
  const id = source.kind === 'video' ? `youtube ${source.id}` : source.ref.replace(/^blob\//, '');
  return /^[0-9a-f]{32}$/.test(id) ? id : keyOf(id);
}

// ---- colours --------------------------------------------------------------------------------------------------------

const PAPER = '#ffffff';
/** The contrast body text needs to be read comfortably (WCAG AA). */
const READABLE = 4.5;

function contrast(one: string, other: string): number {
  const [a, b] = [luminanceOf(one) ?? 0, luminanceOf(other) ?? 0];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** `ink`, moved toward black (white on a dark fill) until it can be read on `fill`. */
function readable(ink: string, fill: string): string {
  const end = lightTextOn(fill) ? '#ffffff' : '#000000';
  for (let step = 0; step < 10; step++) {
    const color = mixHex(ink, end, step / 10);
    if (contrast(color, fill) >= READABLE) return color;
  }
  return end;
}

/** `fill`, made pale enough for `ink` to be read on it. */
function pale(fill: string, ink: string): string {
  for (let step = 0; step < 10; step++) {
    const color = mixHex(fill, PAPER, step / 10);
    if (contrast(ink, color) >= READABLE) return color;
  }
  return PAPER;
}

interface Look {
  text: string;
  muted: string;
  link: string;
  line: string;
  /** A table's header cells. */
  head: string;
  /** Behind code. */
  surface: string;
  styles: ResolvedTheme['styles'];
}

function lookOf(source: ExportSource): Look {
  const { colors, styles } = resolveDocTheme(source.theme, false);
  const text = readable(colors.text, PAPER);
  return {
    text,
    muted: readable(colors.muted, PAPER),
    link: readable(colors.accent, PAPER),
    line: contrast(colors.lines, PAPER) < 1.15 ? '#dddddd' : colors.lines,
    head: pale(colors.header, text),
    surface: pale(colors.surface, text),
    styles,
  };
}

// ---- words ----------------------------------------------------------------------------------------------------------

const LINKS_TITLE: Record<DocLanguage, string> = { en: 'Links', zh: '参考链接', ja: '参考リンク', ko: '참고 링크' };

const styleAttr = (css: readonly (string | false | undefined)[]): string => {
  const kept = css.filter(Boolean);
  return kept.length ? ` style="${escapeAttr(kept.join(';'))}"` : '';
};

/** Only what a reader follows from an article: the web and mail. */
function outsideLink(href: string | undefined, source: ExportSource): string | undefined {
  const to = linkOf(href, source);
  return to && 'href' in to && /^(https?|mailto):/i.test(to.href) ? to.href : undefined;
}

/**
 * What a WeChat reader can open from an article: another article, or an album of them. WeChat takes a link to another
 * site out of the text, and refuses the whole text for one to any other page of its own.
 */
const opensInWeChat = (href: string): boolean => /^https?:\/\/mp\.weixin\.qq\.com\/(?:s[/?]|mp\/appmsgalbum\?)/i.test(href);

/** Whether a link's words already are its address, so a list at the end has nothing to add. */
function saysAddress(words: string, href: string): boolean {
  const bare = (text: string) => text.trim().toLowerCase().replace(/^(https?:\/\/|mailto:)/, '').replace(/\/$/, '');
  return bare(words) === bare(href);
}

/** Code keeps its line breaks and indentation where an editor drops `white-space` too. */
const codeHtml = (text: string): string =>
  escapeXml(text.replaceAll('\t', '    '))
    .replace(/^ +| {2,}/gm, spaces => '\u00a0'.repeat(spaces.length))
    .replaceAll('\n', '<br>');

/** The characters a reader sees in `html` this file wrote: every `<` and `>` in it is a tag's. */
const charactersIn = (html: string): number => Array.from(html.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot);/g, '.')).length;

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The first `max` UTF-16 units of `text`, cut between words or sentences where there is a place near the end. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let head = text.slice(0, max - 1);
  if (/[\ud800-\udbff]$/.test(head)) head = head.slice(0, -1);
  const word = head.lastIndexOf(' ');
  if (word > max * 0.8 && /[A-Za-z0-9]$/.test(head) && /^[A-Za-z0-9]/.test(text.slice(head.length))) head = head.slice(0, word);
  return `${head.trimEnd()}…`;
}

/** The words of a block as its line reads, chips included, without pictures. */
function wordsOf(block: Block, source: ExportSource): string {
  const words = (block.inline ?? []).filter(item => !isAtom(item) || (item.atom !== 'media' && item.atom !== 'footnote'));
  return segmentsOf(words, source, new ExportNotes()).map(segment => segment.text).join('');
}

/** The doc without a first heading that is its title over again (`names`: what else that may say). */
function withoutTitle(source: ExportSource, names: readonly string[]): ExportSource {
  const [first, ...rest] = source.tabs;
  const blocks = trimmed(first?.blocks ?? []);
  return first && repeatsTitle(blocks[0], source, names) ? { ...source, tabs: [{ ...first, blocks: blocks.slice(1) }, ...rest] } : source;
}

/** The words of the heading the blocks open with; '' when they open with something else. */
export function openingHeading(blocks: Block[]): string {
  const [first] = trimmed(blocks);
  return first && headingOf(first) ? oneLine(plainText(first)) : '';
}

/** Whether a block is a heading that says the title, which a service shows above the text itself. */
function repeatsTitle(block: Block | undefined, source: ExportSource, names: readonly string[]): boolean {
  if (!block || !headingOf(block)) return false;
  const words = oneLine(plainText(block));
  return !!words && [source.title, ...names].some(name => oneLine(name) === words);
}

/**
 * What the text opens with, up to {@link DIGEST_MAX} characters: its paragraphs, lists and quotes, or its headings when
 * it has nothing else. The title over again (`names`: what else that may say) is not part of it.
 */
export function articleDigest(given: ExportSource, names: readonly string[] = []): string {
  const source = withoutTitle(given, names);
  const read = (headings: boolean): string => {
    let out = '';
    const visit = (blocks: Block[]): void => {
      for (const block of blocks) {
        if (out.length > DIGEST_MAX) return;
        if (block.type === 'table' || block.type === 'figure' || noteKeyOf(block) !== null) continue;
        if (block.type === 'paragraph' && !!headingOf(block) === headings) out = oneLine(`${out} ${wordsOf(block, source)}`);
        if (block.children) visit(block.children);
      }
    };
    for (const tab of source.tabs) visit(tab.blocks);
    return out;
  };
  return cut(xmlSafe(read(false) || read(true)), DIGEST_MAX);
}

/** An exporter's note in the words of a send. */
function sendNote(note: ExportNote): SendNote {
  const what = /^embed\b/.test(note.what) ? 'chart' : /^pending\b/.test(note.what) ? 'section' : (/^\w+/.exec(note.what)?.[0] ?? note.what);
  return { code: note.code, what, count: note.count };
}

// ---- the article ----------------------------------------------------------------------------------------------------

/** What is around a block: the fill its words stand on. */
interface Place {
  fill: string;
}

const HEADING_LOOK: Record<number, { size: number; margin: string }> = {
  1: { size: 26, margin: '1.2em 0 .5em' },
  2: { size: 22, margin: '1.3em 0 .5em' },
  3: { size: 18, margin: '1.2em 0 .4em' },
  4: { size: 16, margin: '1em 0 .4em' },
  5: { size: 15, margin: '1em 0 .4em' },
  6: { size: 15, margin: '1em 0 .4em' },
};

/** An upload's size in pixels: what the doc keeps, else what the file says. */
function ownSize(attrs: Readonly<Record<string, unknown>>, bytes: Uint8Array): { w: number; h: number } {
  if (validPictureSize(attrs.dims)) return attrs.dims;
  const info = imageInfo(bytes);
  return { w: Math.round(info?.width ?? 0), h: Math.round(info?.height ?? 0) };
}

class ArticleWriter {
  readonly notes = new ExportNotes();
  readonly pictures = new Map<string, ArticlePicture>();
  /** Addresses that left the text, each with its number and the words it stood under. */
  readonly links = new Map<string, { number: number; words: string }>();
  private readonly look: Look;
  private readonly source: ExportSource;
  private readonly request: ArticleRequest;
  private numbers: Map<string, string> = new Map();

  constructor(source: ExportSource, request: ArticleRequest) {
    this.source = source;
    this.request = request;
    this.look = lookOf(source);
  }

  body(): string {
    const { source } = this;
    const names = this.request.names ?? [];
    const isTitle = (words: string) => [source.title, ...names].some(name => oneLine(name) === oneLine(words));
    const several = source.tabs.length > 1;
    const parts = source.tabs.map((tab, index) => {
      this.numbers = headingNumbersOf(tab.blocks);
      const noteIds = new Set(tab.blocks.filter(block => noteKeyOf(block) !== null).map(block => block.id));
      const drawn = footnotesForPrint(tab.blocks);
      const blocks = trimmed(drawn.filter(block => !noteIds.has(block.id)));
      const repeats = index === 0 && repeatsTitle(blocks[0], source, names);
      const name = several && !opensWithName({ name: tab.name, blocks }) && !(index === 0 && (repeats || isTitle(tab.name)));
      const head = name ? this.heading(1, escapeXml(tab.name), [], { fill: PAPER }) : '';
      return head + this.blocks(repeats ? blocks.slice(1) : blocks, { fill: PAPER }) + this.footnotes(drawn.filter(block => noteIds.has(block.id)));
    });
    return parts.join('') + this.linkList();
  }

  private ink(color: string, place: Place): string {
    return place.fill === PAPER ? color : readable(color, place.fill);
  }

  /** A style of the theme beyond its colour and size, which each block sets itself. */
  private themed(key: ThemeStyleKey): string[] {
    const spec = this.look.styles[key];
    if (!spec) return [];
    return [
      ...(spec.italic ? ['font-style:italic'] : []),
      ...(spec.caps ? ['text-transform:uppercase'] : []),
      ...(spec.letterSpacing ? [`letter-spacing:${spec.letterSpacing}em`] : []),
    ];
  }

  root(html: string): string {
    const { text, styles } = this.look;
    return `<section${styleAttr([`color:${text}`, `font-size:${styles.body?.size ?? 16}px`, `line-height:${Math.max(styles.body?.line ?? 1.5, 1.6)}`])}>${html}</section>`;
  }

  // ---- inline ----

  private inline(items: Inline[], place: Place): string {
    let html = '';
    const words: Inline[] = [];
    const flush = () => {
      if (words.length) html += this.runs(segmentsOf(words.splice(0), this.source, this.notes), place);
    };
    for (const item of items) {
      if (!isAtom(item) || item.atom !== 'media') {
        words.push(item);
        continue;
      }
      flush();
      html += this.media(item, place);
    }
    flush();
    return html;
  }

  /** Runs of text; the ones a link holds together are inside it together. */
  private runs(segments: Segment[], place: Place): string {
    let html = '';
    for (let at = 0; at < segments.length; ) {
      const href = outsideLink(segments[at]!.marks?.link, this.source);
      let end = at + 1;
      while (href !== undefined && end < segments.length && outsideLink(segments[end]!.marks?.link, this.source) === href) end++;
      const run = segments.slice(at, end);
      const inside = run.map(segment => this.run(segment, href !== undefined, place)).join('');
      html += href === undefined ? inside : this.link(inside, run.map(segment => segment.text).join(''), href, place);
      at = end;
    }
    return html;
  }

  /** Words that go to `href`: a link, or its number in the list at the end. */
  private link(html: string, words: string, href: string, place: Place): string {
    if (this.request.links === 'keep' || opensInWeChat(href)) return `<a href="${escapeAttr(href)}"${styleAttr([`color:${this.ink(this.look.link, place)}`])}>${html}</a>`;
    if (saysAddress(words, href)) return html;
    let entry = this.links.get(href);
    if (!entry) this.links.set(href, (entry = { number: this.links.size + 1, words: oneLine(words) }));
    return `${html}<sup style="font-size:.75em;line-height:0">[${entry.number}]</sup>`;
  }

  private run(segment: Segment, linked: boolean, place: Place): string {
    const marks = segment.marks ?? {};
    let html = escapeXml(segment.text).replaceAll('\n', '<br>');
    if (marks.code) html = `<code${styleAttr(['padding:.1em .3em', 'border-radius:3px', `background:${this.look.surface}`, place.fill !== PAPER && `color:${this.look.text}`, 'font-family:Menlo,Consolas,monospace', 'font-size:.9em'])}>${html}</code>`;
    if (marks.baseline === 'super' || marks.baseline === 'sub') {
      const tag = marks.baseline === 'super' ? 'sup' : 'sub';
      html = `<${tag} style="font-size:.75em;line-height:0">${html}</${tag}>`;
    }
    if (marks.underline) html = `<u>${html}</u>`;
    if (marks.strike) html = `<s>${html}</s>`;
    if (marks.italic) html = `<em>${html}</em>`;
    if (marks.bold) html = `<strong>${html}</strong>`;
    const css = this.runStyle(marks, linked, place);
    return css.length ? `<span${styleAttr(css)}>${html}</span>` : html;
  }

  private runStyle(marks: Marks, linked: boolean, place: Place): string[] {
    const { color, highlight } = exportMarkColors(marks, linked, this.source.theme);
    const fill = highlight ? pale(`#${highlight}`, this.look.text) : undefined;
    const css: string[] = [];
    if (color) css.push(`color:${readable(`#${color}`, fill ?? place.fill)}`);
    else if (fill && place.fill !== PAPER && !linked) css.push(`color:${this.look.text}`);
    if (fill) css.push(`background-color:${fill}`);
    if (isDocFont(marks.fontFamily)) css.push(`font-family:${fontOf(marks.fontFamily)}`);
    if (isFontSize(marks.fontSize)) css.push(`font-size:${marks.fontSize}pt`);
    return css;
  }

  // ---- pictures ----

  private media(item: Atom, place: Place): string {
    const attrs = item.attrs ?? {};
    const video = hostedVideoOf(attrs);
    if (video) {
      this.notes.add('kept_as_text', 'video');
      const still = (this.request.hasStill ?? (id => !!this.source.still?.(id)))(video.id);
      const share = SIZE_SHARE[String(attrs.width)] ?? 1;
      const picture = still
        ? this.picture({ kind: 'video', id: video.id }, { mime: 'image/jpeg', alt: video.title || UNTITLED_VIDEO, w: 480, h: 360 }, [`width:${share * 100}%`, ...placed(imageAlignOf(attrs.align))])
        : '';
      const line = `▶ ${video.title || UNTITLED_VIDEO}`;
      const shown = picture && this.request.links === 'keep' ? `<a href="${escapeAttr(video.url)}">${picture}</a>` : picture;
      return `${shown}${shown ? '<br>' : ''}${this.link(escapeXml(line), line, video.url, place)}`;
    }
    if (isVideoMime(attrs.mime)) {
      this.notes.add('kept_as_text', 'video');
      const line = `▶ ${mediaLabel(attrs)}`;
      const address = typeof attrs.blob === 'string' ? this.request.videoAddress?.(attrs.blob) : undefined;
      return address ? this.link(escapeXml(line), line, address, place) : escapeXml(line);
    }
    const image = imageOf(item, this.source);
    if (!image?.ref) {
      this.notes.add('dropped', 'image');
      return '';
    }
    const { crop } = image;
    const svg = image.mime === 'image/svg+xml';
    const whole = ownSize(attrs, image.bytes);
    const size = { w: Math.round(whole.w * (crop?.w ?? 1)), h: Math.round(whole.h * (crop?.h ?? 1)) };
    const html = this.picture(
      svg ? { kind: 'svg', svg: new TextDecoder().decode(image.bytes) } : { kind: 'blob', ref: image.ref },
      { mime: image.mime, alt: image.alt, ...size, ...(crop ? { crop } : {}) },
      [image.share ? `width:${image.share * 100}%` : image.width ? `width:${Math.round(image.width)}px` : '', ...placed(image.align)],
      image.ref,
    );
    if (!html) {
      this.notes.add('dropped', 'image');
      return '';
    }
    const href = outsideLink(item.marks?.link, this.source);
    return href === undefined ? html : this.link(html, image.alt, href, place);
  }

  /** The `<img>` of a picture; empty when it could not be made. */
  private picture(source: ArticlePicture['source'], facts: Pick<ArticlePicture, 'mime' | 'alt' | 'w' | 'h' | 'crop'>, css: string[], ref?: string): string {
    const key = pictureKey(source, ref, facts.crop);
    if (this.request.without?.has(key)) return '';
    let picture = this.pictures.get(key);
    if (!picture) this.pictures.set(key, (picture = { name: `p${this.pictures.size + 1}`, key, source, ...facts, alt: xmlSafe(facts.alt) }));
    return `<img src="${ARTICLE_PICTURE_SCHEME}${picture.name}" alt="${escapeAttr(oneLine(facts.alt))}"${styleAttr(['max-width:100%', 'height:auto', ...css])}>`;
  }

  private embed(block: Block, place: Place): string {
    const { drawing, caption, align, pixels, ratio, frameHeight } = embedOf(block, this.source);
    let picture = '';
    if (drawing) {
      // A chart given a height keeps its shape inside it.
      const widest = frameHeight ? Math.round((frameHeight * drawing.width) / drawing.height) : Infinity;
      const width = pixels ? `width:${Math.round(Math.min(pixels, widest))}px` : `width:${ratio === 1 / 3 ? 33.3 : ratio * 100}%`;
      picture = this.picture({ kind: 'svg', svg: drawing.svg }, { mime: 'image/svg+xml', alt: drawing.title, w: drawing.width, h: drawing.height }, [
        width,
        !pixels && Number.isFinite(widest) ? `max-width:${widest}px` : '',
      ]);
      if (!picture) this.notes.add('dropped', 'chart');
    } else noteEmbed(this.notes);
    if (!picture && !caption) return '';
    const words = caption ? `<figcaption${styleAttr(this.captionStyle('.4em 0 0', place))}>${escapeXml(caption)}</figcaption>` : '';
    return `<figure${styleAttr(['margin:0 0 1em', align !== 'left' && `text-align:${align}`])}>${picture}${words}</figure>`;
  }

  private captionStyle(margin: string, place: Place): string[] {
    return [`margin:${margin}`, `color:${this.ink(this.look.muted, place)}`, 'font-size:.875em', ...this.themed('caption')];
  }

  // ---- blocks ----

  blocks(blocks: Block[], place: Place): string {
    return blocks.map(block => this.block(block, place)).join('');
  }

  private block(block: Block, place: Place): string {
    switch (block.type) {
      case 'paragraph':
        return this.paragraph(block, place);
      case 'codeBlock':
        return isContents(block) ? this.contents(block) : this.code(block);
      case 'horizontalRule':
        return `<hr${styleAttr(['margin:1.5em 0', 'border:0', `border-top:1px solid ${this.look.line}`])}>`;
      case 'pending':
        notePending(this.notes);
        return '';
      case 'embed':
        return this.embed(block, place);
      case 'blockquote':
        return `<blockquote${styleAttr(['margin:0 0 1em', 'padding:0 0 0 1em', `border-left:3px solid ${this.look.line}`, `color:${this.ink(this.look.muted, place)}`, ...this.themed('quote')])}>${this.blocks(block.children ?? [], place)}</blockquote>`;
      case 'figure':
        return this.figure(block, place);
      case 'list':
        return this.list(block, place, 0);
      case 'table':
        return this.table(block);
      default:
        return this.blocks(block.children ?? [], place);
    }
  }

  private heading(level: number, html: string, css: string[], place: Place): string {
    const key = `h${level}` as ThemeStyleKey;
    const spec = this.look.styles[key];
    const { size, margin } = HEADING_LOOK[level]!;
    const color = spec?.color ?? (level === 6 ? this.look.muted : undefined);
    const own = [
      `margin:${margin}`,
      `font-size:${spec?.size ?? size}px`,
      // The doc's own fonts do not go along, and weight is what tells a heading in any other.
      `font-weight:${Math.max(spec?.weight ?? 600, 600)}`,
      `line-height:${spec?.line ?? 1.35}`,
      color && `color:${readable(color, place.fill)}`,
      ...this.themed(key),
    ];
    return `<h${level}${styleAttr([...own, ...css])}>${html}</h${level}>`;
  }

  /** `margin`: the space around it, when the block it is in sets it. */
  private paragraph(block: Block, place: Place, margin = '0 0 1em'): string {
    const html = this.inline(block.inline ?? [], place);
    const number = this.numbers.get(block.id);
    const level = headingOf(block);
    if (level) return html ? this.heading(level, `${number ? `${escapeXml(number)} ` : ''}${html}`, paragraphStyle(block), place) : '';
    // A picture that could not come along leaves no empty line behind.
    if (!html && (block.inline ?? []).some(item => isAtom(item) && item.atom === 'media')) return '';
    return `<p${styleAttr([`margin:${margin}`, ...paragraphStyle(block)])}>${html || '<br>'}</p>`;
  }

  private code(block: Block): string {
    const text = segmentsOf(block.inline ?? [], this.source, this.notes).map(segment => segment.text).join('');
    return `<pre${styleAttr(['margin:0 0 1em', 'padding:12px 14px', 'border-radius:4px', `background:${this.look.surface}`, `color:${this.look.text}`, 'font-family:Menlo,Consolas,monospace', 'font-size:13px', 'line-height:1.6', 'white-space:pre-wrap', 'word-break:break-word'])}><code>${codeHtml(text)}</code></pre>`;
  }

  /** The headings it lists, as lines: nothing outside the doc can go to them. */
  private contents(block: Block): string {
    const lines = this.source.anchors?.contents?.get(block.id) ?? [];
    if (!lines.length) return '';
    const items = lines.map(line => `<p${styleAttr([`margin:0 0 .3em ${line.indent ? `${line.indent * 1.2}em` : '0'}`, line.group && 'font-weight:600'])}>${escapeXml(line.text)}</p>`);
    return `<section style="margin:0 0 1em">${items.join('')}</section>`;
  }

  private figure(block: Block, place: Place): string {
    const children = block.children ?? [];
    const align = children[0]?.inline ? pictureOnlyAlign(children[0].inline) : undefined;
    const html = children
      .map((child, index) => {
        if (index === 0 && child.type === 'paragraph') return this.paragraph(child, place, '0');
        if (child.type !== 'paragraph') return this.block(child, place);
        const words = this.inline(child.inline ?? [], place);
        return words ? `<figcaption${styleAttr([...this.captionStyle('.4em 0 0', place), align && `text-align:${align}`, ...paragraphStyle(child)])}>${words}</figcaption>` : '';
      })
      .join('');
    return html ? `<figure style="margin:0 0 1em">${html}</figure>` : '';
  }

  private list(block: Block, place: Place, depth: number): string {
    const { kind, numbering, start } = block.attrs ?? {};
    const items = (block.children ?? []).map(item => this.item(item, kind === 'check' ? (item.attrs?.checked === true ? '☑ ' : '☐ ') : '', place, depth));
    if (!items.length) return '';
    const margin = `margin:${depth ? '.3em 0 0' : '0 0 1em'}`;
    if (kind === 'check') return `<ul${styleAttr([margin, `padding-left:${depth ? '1.2em' : '0'}`, 'list-style:none'])}>${items.join('')}</ul>`;
    if (kind !== 'ordered') return `<ul${styleAttr([margin, 'padding-left:1.5em'])}>${items.join('')}</ul>`;
    const given = typeof numbering === 'string' && Object.hasOwn(NUMBERINGS, numbering) ? NUMBERINGS[numbering] : undefined;
    // A list inside a list takes the next kind of number, as the page draws it.
    const type = given ?? ['decimal', 'lower-alpha', 'lower-roman'][Math.min(depth, 2)]!;
    const from = Number(start);
    const first = start !== undefined && Number.isInteger(from) && from !== 1 ? ` start="${from}"` : '';
    return `<ol${first}${styleAttr([margin, 'padding-left:1.6em', type !== 'decimal' && `list-style-type:${type}`])}>${items.join('')}</ol>`;
  }

  /** An item's first paragraph is the item's own line; what follows stands under it. */
  private item(item: Block, box: string, place: Place, depth: number): string {
    const [first, ...rest] = item.children ?? [];
    const line = first?.type === 'paragraph' && !headingOf(first) ? first : null;
    const under = (blocks: Block[]) => blocks.map(child => (child.type === 'list' ? this.list(child, place, depth + 1) : child.type === 'paragraph' ? this.paragraph(child, place, '.3em 0 0') : this.block(child, place))).join('');
    const html = line ? `${box}${this.inline(line.inline ?? [], place)}${under(rest)}` : `${box}${under(item.children ?? [])}`;
    return `<li${styleAttr(['margin:0 0 .3em', ...(line ? paragraphStyle(line) : [])])}>${html}</li>`;
  }

  private table(block: Block): string {
    const rows = block.children ?? [];
    if (!rows.length) return '';
    const widths = (rows[0]!.children ?? []).map(cell => columnWidths(cell.attrs?.colwidth).reduce((sum, width) => sum + width, 0));
    const total = widths.reduce((sum, width) => sum + width, 0);
    const sized = widths.length > 0 && widths.every(width => width > 0);
    const borders = storedBlockStyle('table', 'borders', block.attrs?.borders);
    const line = `1px solid ${this.look.line}`;
    const edge = borders === 'none' ? ['border:0'] : borders === 'horizontal' ? ['border:0', `border-top:${line}`, `border-bottom:${line}`] : [`border:${line}`];
    const cellHtml = (cell: Block, width: number | undefined): string => {
      const header = cell.attrs?.header === true;
      const tag = header ? 'th' : 'td';
      const own = hexColor(cell.attrs?.background);
      const fill = own ? `#${own}` : header ? this.look.head : PAPER;
      const { align, colspan, rowspan } = cell.attrs ?? {};
      const css = [
        ...edge,
        'padding:6px 10px',
        width !== undefined && `width:${width}%`,
        'vertical-align:top',
        `text-align:${align === 'center' || align === 'right' ? align : 'left'}`,
        header && 'font-weight:600',
        fill !== PAPER && `background:${fill}`,
        own && lightTextOn(fill) && 'color:#ffffff',
      ];
      const span = `${spanOf(colspan) > 1 ? ` colspan="${spanOf(colspan)}"` : ''}${spanOf(rowspan) > 1 ? ` rowspan="${spanOf(rowspan)}"` : ''}`;
      return `<${tag}${span}${styleAttr(css)}>${this.cell(cell.children ?? [], { fill })}</${tag}>`;
    };
    const rowHtml = (row: Block, index: number) =>
      `<tr>${(row.children ?? []).map((cell, column) => cellHtml(cell, index === 0 && sized ? Math.round((widths[column]! / total) * 1000) / 10 : undefined)).join('')}</tr>`;
    const stored = storedBlockStyle('table', 'align', block.attrs?.align);
    // An aligned table is as wide as its columns ask, not the whole line.
    const width = stored === undefined || stored === 'full' ? 'width:100%' : sized ? `width:${total}px` : '';
    const side = stored === 'center' ? 'margin:0 auto 1em' : stored === 'right' ? 'margin:0 0 1em auto' : 'margin:0 0 1em';
    return `<table${styleAttr([side, width, 'max-width:100%', 'border-collapse:collapse', 'font-size:.9em', 'line-height:1.5'])}><tbody>${rows.map(rowHtml).join('')}</tbody></table>`;
  }

  /** What a cell holds: one paragraph is the cell's own text. */
  private cell(blocks: Block[], place: Place): string {
    const [only] = blocks;
    if (blocks.length === 1 && only!.type === 'paragraph' && !headingOf(only!) && !paragraphStyle(only!).length) return this.inline(only!.inline ?? [], place) || '<br>';
    return blocks.map((block, index) => (block.type === 'paragraph' ? this.paragraph(block, place, index ? '.4em 0 0' : '0') : this.block(block, place))).join('');
  }

  // ---- the end ----

  private smallPrint(html: string[]): string {
    const css = styleAttr(['margin:0 0 .4em', `color:${this.look.muted}`, 'font-size:.875em', 'word-break:break-word']);
    return html.map(line => `<p${css}>${line}</p>`).join('');
  }

  /** The tab's notes, each opening with its number, under a line. */
  private footnotes(notes: Block[]): string {
    if (!notes.length) return '';
    const rule = `<hr${styleAttr(['margin:2em 0 1em', 'border:0', `border-top:1px solid ${this.look.line}`])}>`;
    return rule + this.smallPrint(notes.map(note => this.inline(note.inline ?? [], { fill: PAPER })));
  }

  private linkList(): string {
    if (!this.links.size) return '';
    const title = `<p${styleAttr(['margin:2em 0 .6em', 'font-weight:600'])}>${LINKS_TITLE[this.source.language]}</p>`;
    return title + this.smallPrint([...this.links].map(([href, { number, words }]) => `[${number}] ${words ? `${escapeXml(cut(words, 80))}: ` : ''}${escapeXml(href.replace(/^mailto:/i, ''))}`));
  }
}

const NUMBERINGS: Record<string, string> = { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' };

/** A picture set to the middle or the right stands on a line of its own there, as on the page. */
const placed = (align: 'center' | 'right' | undefined): string[] => (align ? ['display:block', `margin:0 ${align === 'center' ? 'auto' : '0 0 auto'}`] : []);

/** A web font is not there to load, so its kind stands in. */
function fontOf(font: DocFont): string {
  if (isDeviceFont(font)) return DEVICE_FONTS[font].stack;
  return { sans: 'sans-serif', serif: 'serif', mono: 'monospace' }[fontKindOf(font)];
}

/** A paragraph's own indent, spacing and alignment. */
function paragraphStyle(block: Block): string[] {
  const value = (key: 'indent' | 'lineSpacing' | 'spaceBefore' | 'spaceAfter' | 'align') => storedBlockStyle('paragraph', key, block.attrs?.[key]);
  const [indent, line, before, after, align] = [value('indent'), value('lineSpacing'), value('spaceBefore'), value('spaceAfter'), value('align')];
  return [
    ...(indent !== undefined ? [`padding-left:${indent}pt`] : []),
    ...(line !== undefined ? [`line-height:${Number(line) / 100}`] : []),
    ...(before !== undefined ? [`margin-top:${before}pt`] : []),
    ...(after !== undefined ? [`margin-bottom:${after}pt`] : []),
    ...(align !== undefined ? [`text-align:${align}`] : []),
  ];
}

const blank = (block: Block): boolean => block.type === 'paragraph' && (block.inline ?? []).every(item => (isAtom(item) ? item.atom === 'hardBreak' : !item.ch.trim()));

/** The blocks without the empty lines before the first words and after the last. */
function trimmed(blocks: Block[]): Block[] {
  let from = 0;
  let to = blocks.length;
  while (from < to && blank(blocks[from]!)) from++;
  while (to > from && blank(blocks[to - 1]!)) to--;
  return blocks.slice(from, to);
}

/**
 * The article of `source`, whose tabs hold the doc's own blocks: links inside the doc looked up (`linkAnchors`), open
 * suggestions out (`committed`), footnotes not yet drawn for print.
 */
export function renderArticle(source: ExportSource, request: ArticleRequest): Article {
  const title = oneLine(xmlSafe(source.title)) || 'Untitled';
  const writer = new ArticleWriter(source, request);
  const html = writer.root(writer.body());
  return {
    title,
    digest: articleDigest(source, request.names),
    language: source.language,
    html,
    characters: charactersIn(html),
    pictures: [...writer.pictures.values()],
    notes: mergeNotes(writer.notes.list().map(sendNote)),
  };
}

function mergeNotes(notes: SendNote[]): SendNote[] {
  const merged: SendNote[] = [];
  for (const note of notes) {
    const same = merged.find(other => other.code === note.code && other.what === note.what);
    if (same) same.count += note.count;
    else merged.push({ ...note });
  }
  return merged;
}

/** The uploaded pictures in the text, in order, each once: what a cover can be picked from (an SVG can't be one). */
export function articleUploads(source: ExportSource): { ref: string; alt: string; w: number; h: number }[] {
  const found = new Map<string, { ref: string; alt: string; w: number; h: number }>();
  for (const tab of source.tabs)
    for (const { block } of walk(tab.blocks))
      for (const item of block.inline ?? []) {
        if (!isAtom(item) || item.atom !== 'media' || hostedVideoOf(item.attrs) || isVideoMime(item.attrs?.mime)) continue;
        const image = imageOf(item, source);
        if (!image?.ref || image.mime === 'image/svg+xml' || found.has(image.ref)) continue;
        const { w, h } = ownSize(item.attrs ?? {}, image.bytes);
        found.set(image.ref, { ref: image.ref, alt: image.alt, w, h });
      }
  return [...found.values()];
}
