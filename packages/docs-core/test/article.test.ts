/** A doc as an article: HTML another editor takes in, with inline styles only and its pictures named. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  type ArticleRequest,
  articleDigest,
  articleUploads,
  type Block,
  type ExportSource,
  type Inline,
  languageOf,
  linkAnchors,
  type Marks,
  needsMaking,
  openingHeading,
  placeArticlePictures,
  renderArticle,
  type DocTheme,
} from '../src/index.ts';

let serial = 0;
const id = () => `t.${++serial}`;
const words = (text: string, marks?: Marks): Inline[] => Array.from(text, ch => ({ id: id(), ch, ...(marks ? { marks } : {}) }));
const atom = (kind: string, attrs: Record<string, unknown> = {}, marks?: Marks): Inline => ({ id: id(), atom: kind as 'media', attrs, ...(marks ? { marks } : {}) });
const p = (inline: string | Inline[], attrs?: Record<string, unknown>): Block => ({ id: id(), type: 'paragraph', inline: typeof inline === 'string' ? words(inline) : inline, ...(attrs ? { attrs } : {}) });
const h = (level: number, text: string): Block => p(text, { heading: level });
const box = (type: Block['type'], children: Block[], attrs?: Record<string, unknown>): Block => ({ id: id(), type, children, ...(attrs ? { attrs } : {}) });
const code = (text: string, language?: string): Block => ({ id: id(), type: 'codeBlock', inline: words(text), ...(language ? { attrs: { language } } : {}) });

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAFCAYAAAB8ZH1oAAAAEklEQVR4nGP8z8Dwn4EIwDiqEADzkgT8cYjzpwAAAABJRU5ErkJggg==', 'base64'));
const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20"/></svg>';
const PHOTO = 'blob/0123456789abcdef0123456789abcdef';
const DRAWN = 'blob/fedcba9876543210fedcba9876543210';
const CHART = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="9" height="9"/></svg>', width: 200, height: 100, title: 'Sales "A" <B>' };

function sourceOf(blocks: Block[] | { name: string; blocks: Block[] }[], over: Partial<ExportSource> = {}): ExportSource {
  const given = blocks.length && 'name' in blocks[0]! ? (blocks as { name: string; blocks: Block[] }[]) : [{ name: 'Tab 1', blocks: blocks as Block[] }];
  const { tabs, anchors } = linkAnchors(given.map((tab, index) => ({ id: `0000000${index}-0000`, ...tab })));
  return {
    title: 'The plan', rev: 1, paper: 'a4', tabs, anchors, enums: {}, names: {}, refs: {}, fonts: { headings: 'serif', text: 'sans' }, theme: null, language: languageOf(tabs),
    blob: ref => (ref === PHOTO ? PNG : ref === DRAWN ? new TextEncoder().encode(SVG_TEXT) : null),
    visual: ref => (ref === 'node/chart' ? CHART : null),
    ...over,
  };
}
const make = (blocks: Parameters<typeof sourceOf>[0], request: Partial<ArticleRequest> = {}, over: Partial<ExportSource> = {}) => renderArticle(sourceOf(blocks, over), { links: 'keep', ...request });
const hashOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 32);
/** The words alone. */
const textOf = (html: string) => html.replace(/<br>/g, '\n').replace(/<[^>]*>/g, '');

const everything = (): Block[] => [
  h(1, 'The plan'),
  p([...words('Bold', { bold: true }), ...words(' link', { link: 'https://example.com/?a=1&b="2"' }), ...words(' x<y & "z"'), atom('footnote', { footnote: 7 })]),
  h(2, 'Lists'),
  box('list', [box('listItem', [p('One'), box('list', [box('listItem', [p('Inner')])], { kind: 'ordered' })])], { kind: 'ordered', start: 3 }),
  box('list', [box('listItem', [p('Done')], { checked: true }), box('listItem', [p('Open')], { checked: false })], { kind: 'check' }),
  box('blockquote', [p('Said')]),
  code('if (a) {\n\tb();\n  c  d\n}'),
  box('table', [box('tableRow', [box('cell', [p('Head')], { header: true }), box('cell', [p('B')], { background: '#102030' })])]),
  { id: id(), type: 'horizontalRule' },
  { id: id(), type: 'pending' },
  p([atom('media', { blob: PHOTO, dims: { w: 10, h: 5 }, alt: 'A "photo" <1>' })]),
  p([atom('media', { blob: PHOTO, dims: { w: 10, h: 5 }, crop: { x: 0.5, y: 0, w: 0.5, h: 1 } })]),
  p([atom('media', { blob: DRAWN, alt: 'Drawn' })]),
  { id: id(), type: 'embed', attrs: { ref: 'node/chart', caption: 'Up <again>', width: 'medium', align: 'center' } },
  p([atom('media', { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', alt: 'Song' })]),
  p('The note.', { footnote: 7 }),
];

describe('a doc as an article', () => {
  it('has inline styles only, and escapes every word and address', () => {
    for (const links of ['keep', 'notes'] as const) {
      const { html } = make(everything(), { links, hasStill: () => true });
      assert.doesNotMatch(html, /<style|<script|<svg|<link|<iframe|position:|url\(|var\(|javascript:|data:/i);
      const allowed: Record<string, RegExp> = { a: /^(href|style)$/, img: /^(src|alt|style)$/, td: /^(colspan|rowspan|style)$/, th: /^(colspan|rowspan|style)$/, ol: /^(start|style)$/ };
      for (const [, tag, attrs] of html.matchAll(/<([a-z0-9]+)((?: [^>]*)?)>/g)) {
        for (const [, name] of attrs!.matchAll(/ ([a-z-]+)="[^"]*"/g)) assert.match(name!, allowed[tag!] ?? /^style$/, `${name} on <${tag}>`);
        assert.equal(attrs!.replace(/ [a-z-]+="[^"]*"/g, ''), '', `<${tag}${attrs}>`);
      }
      assert.match(html, / x&lt;y &amp; "z"/);
      assert.match(html, /alt="A &quot;photo&quot; &lt;1&gt;"/);
      assert.match(html, /Up &lt;again&gt;<\/figcaption>/);
    }
    assert.match(make(everything()).html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=%222%22" style="color:#[0-9a-f]{6}"> link<\/a>/);
  });

  it('keeps only web and mail links, and turns links inside the doc into words', () => {
    const target = h(2, 'Costs');
    const { html } = make([
      p([...words('bad', { link: 'javascript:alert(1)' }), ...words(' file', { link: 'file:///etc/passwd' }), ...words(' call', { link: 'tel:123' }), ...words(' mail', { link: 'mailto:me@example.com' }), ...words(' there', { link: `#${target.id}` })]),
      code('', 'toc'),
      target,
    ]);
    assert.deepEqual([...html.matchAll(/href="([^"]*)"/g)].map(match => match[1]), ['mailto:me@example.com']);
    assert.match(textOf(html), /bad file call mail there/);
    // The table of contents keeps its lines.
    assert.match(html, /<section[^>]*><p[^>]*>Costs<\/p><\/section>/);
  });

  it('leaves out a first heading that is the title over again, and no other', () => {
    assert.doesNotMatch(make([h(1, ' The  plan '), p('Text')]).html, /<h1/);
    assert.match(make([h(1, 'Another'), p('Text')]).html, /<h1[^>]*>Another<\/h1>/);
    assert.doesNotMatch(make([h(1, 'Another'), p('Text')], { names: ['Another'] }).html, /<h1/);
    assert.match(make([p('Text'), h(1, 'The plan')]).html, /<h1[^>]*>The plan<\/h1>/);
    // Empty lines around the text go too.
    assert.match(make([p(''), h(1, 'The plan'), p('Text'), p('')]).html, /^<section[^>]*><p[^>]*>Text<\/p><\/section>$/);
    assert.equal(openingHeading([p(''), h(3, 'Mine')]), 'Mine');
    assert.equal(openingHeading([p('Mine')]), '');
  });

  it('numbers links at the end when the service takes them out, each address once', () => {
    const link = (text: string, href: string) => words(text, { link: href });
    const { html } = make(
      [p([...link('docs', 'https://example.com/a'), ...words(', '), ...link('again', 'https://example.com/a'), ...words(', '), ...link('b', 'https://example.com/b'), ...words(', '), ...link('old', 'https://mp.weixin.qq.com/s/x'), ...words(', '), ...link('https://example.org', 'https://example.org/'), ...words(', '), ...link('bo', 'https://e.com/c'), ...words('ld', { link: 'https://e.com/c', bold: true })])],
      { links: 'notes' },
    );
    assert.match(textOf(html), /^docs\[1\], again\[1\], b\[2\], old, https:\/\/example\.org, bold\[3\]Links\[1\] docs: https:\/\/example\.com\/a\[2\] b: https:\/\/example\.com\/b\[3\] bold: https:\/\/e\.com\/c$/);
    // WeChat opens its own articles from an article.
    assert.deepEqual([...html.matchAll(/href="([^"]*)"/g)].map(match => match[1]), ['https://mp.weixin.qq.com/s/x']);
    const own = (href: string) => [...make([p(link('there', href))], { links: 'notes' }).html.matchAll(/href="([^"]*)"/g)].length;
    assert.deepEqual(['https://mp.weixin.qq.com/s?__biz=a&mid=1', 'https://mp.weixin.qq.com/mp/appmsgalbum?__biz=a&album_id=1', 'https://mp.weixin.qq.com/', 'https://mp.weixin.qq.com/cgi-bin/home', 'https://mp.weixin.qq.com/search'].map(own), [1, 1, 0, 0, 0], 'it refuses a text with a link to its other pages');
    assert.match(make([p([...words('看'), ...link('这里', 'https://example.com')])], { links: 'notes' }).html, /参考链接/);
  });

  it('puts footnotes at the end, with raised numbers in the text', () => {
    const { html } = make([p([...words('A'), atom('footnote', { footnote: 9 })]), p('B'), p('Note.', { footnote: 9 }), p('Nobody points here.', { footnote: 4 })]);
    assert.match(html, /A<sup style="[^"]*">1<\/sup><\/p><p[^>]*>B<\/p><hr[^>]*><p[^>]*><sup[^>]*>1<\/sup> Note\.<\/p><\/section>$/);
    assert.doesNotMatch(html, /Nobody/);
  });

  it('draws checkboxes as characters, keeps the numbers of a list, and code as it is laid out', () => {
    const { html } = make(everything());
    assert.match(html, /<li[^>]*>☑ Done<\/li><li[^>]*>☐ Open<\/li>/);
    assert.match(html, /<ol start="3"[^>]*><li[^>]*>One<ol style="[^"]*list-style-type:lower-alpha"><li[^>]*>Inner/);
    assert.match(html, /<pre style="[^"]*white-space:pre-wrap[^"]*"><code>if \(a\) \{<br>\u00a0\u00a0\u00a0\u00a0b\(\);<br>\u00a0\u00a0c\u00a0\u00a0d<br>\}<\/code><\/pre>/);
  });

  it('gives each cell its own border, and words that can be read on its fill', () => {
    const table = (attrs?: Record<string, unknown>) => make([box('table', [box('tableRow', [box('cell', [p('A')], { background: '#102030' }), box('cell', [p(words('link', { link: 'https://example.com' }))], { background: '#102030' })])], attrs)]).html;
    assert.equal([...table().matchAll(/<td style="border:1px solid #[0-9a-f]{6};/g)].length, 2);
    assert.match(table(), /background:#102030;color:#ffffff/);
    const onDark = /<a [^>]*color:#([0-9a-f]{6})/.exec(table())![1]!;
    const onWhite = /<a [^>]*color:#([0-9a-f]{6})/.exec(make([p(words('link', { link: 'https://example.com' }))]).html)![1]!;
    assert.notEqual(onDark, onWhite);
    assert.match(table({ borders: 'horizontal' }), /<td style="border:0;border-top:1px solid/);
    assert.match(table({ borders: 'none' }), /<td style="border:0;padding/);
  });

  it('takes the theme’s colours, made readable on a white page', () => {
    const theme: DocTheme = { id: 'warm', colors: { text: '#f5f5f5', accent: '#ffe680', background: '#101010', surface: '#202020', header: '#303030' } };
    const luminance = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, index) => sum + c * [0.2126, 0.7152, 0.0722][index]!, 0);
    const { html } = make([p([...words('Text'), ...words('link', { link: 'https://example.com' }), ...words('role', { textColor: 'theme-accent-light' })]), code('x')], {}, { theme });
    const colors = [...html.matchAll(/(?<!-)color:(#[0-9a-f]{6})/g)].map(match => match[1]!);
    assert.ok(colors.length >= 3);
    for (const color of colors) assert.ok(1.05 / (luminance(color) + 0.05) >= 4.5, color);
    const behind = /<pre style="[^"]*background:(#[0-9a-f]{6})/.exec(html)![1]!;
    assert.ok(luminance(behind) > 0.5, behind);
    assert.match(make([p(words('link', { link: 'https://example.com' }))], {}, { theme: { colors: { accent: '#335566' } } }).html, /color:#335566/);
  });

  it('names pictures, says which must be made, and gives the same picture the same key', () => {
    const one = make(everything());
    assert.deepEqual(one.pictures.map(({ name, source, crop, w, h }) => [name, source.kind, !!crop, w, h]), [['p1', 'blob', false, 10, 5], ['p2', 'blob', true, 5, 5], ['p3', 'svg', false, 40, 20], ['p4', 'svg', false, 200, 100]]);
    assert.deepEqual(one.pictures.map(needsMaking), [false, true, true, true]);
    assert.deepEqual([...one.html.matchAll(/<img src="([^"]*)"/g)].map(match => match[1]), ['oa-picture:p1', 'oa-picture:p2', 'oa-picture:p3', 'oa-picture:p4']);
    for (const { key } of one.pictures) assert.match(key, /^[0-9a-f]{32}$/);
    // An upload's own id is its bytes' hash. The others are fixed: a snapshot's files are named by them.
    assert.deepEqual(one.pictures.map(picture => picture.key), [PHOTO.slice(5), hashOf(`${PHOTO.slice(5)} 0.5 0 0.5 1`), hashOf(SVG_TEXT), hashOf(CHART.svg)]);
    assert.deepEqual(make(everything()).pictures.map(picture => picture.key), one.pictures.map(picture => picture.key));
    const twice = make([p([atom('media', { blob: PHOTO })]), p([atom('media', { blob: PHOTO, width: 'small' })])]);
    assert.equal(twice.pictures.length, 1);
    assert.equal([...twice.html.matchAll(/oa-picture:p1"/g)].length, 2);
    assert.equal(placeArticlePictures('<img src="oa-picture:p1" alt="">', name => `https://x.test/${name}?a&b`), '<img src="https://x.test/p1?a&amp;b" alt="">');
  });

  it('escapes > in every attribute, so a reader that ends a tag at the first one loses no picture', () => {
    const chart = { ...CHART, title: 'Costs > income' };
    const { html } = make([
      p([atom('media', { blob: PHOTO, dims: { w: 10, h: 5 }, alt: 'File > Export > "PDF"' })]),
      p([atom('media', { blob: DRAWN, alt: '-->' })]),
      p(words('a menu', { link: 'https://example.com/?from=a>b' })),
      { id: id(), type: 'embed', attrs: { ref: 'node/chart' } },
    ], {}, { visual: () => chart });
    const pictures = [...html.matchAll(/<img\b[^>]*>/g)].map(([tag]) => tag);
    assert.equal(pictures.length, 3);
    for (const [i, tag] of pictures.entries()) assert.match(tag, new RegExp(`^<img src="oa-picture:p${i + 1}" alt="[^"]*" style="[^"]*">$`));
    assert.match(pictures[0]!, /alt="File &gt; Export &gt; &quot;PDF&quot;"/);
    assert.match(pictures[1]!, /alt="--&gt;"/);
    assert.match(html, /<a href="https:\/\/example\.com\/\?from=a(?:&gt;|%3E)b"/);
    assert.doesNotMatch(html.replace(/<[^<>]*>/g, ''), /[<>]/);
    assert.match(placeArticlePictures(pictures[0]!, () => 'https://x.test/a>b'), /^<img src="https:\/\/x\.test\/a&gt;b" alt="[^">]*" style="[^"]*">$/);
  });

  it('leaves out and counts what could not come along', () => {
    const all = make(everything());
    const chart = all.pictures.at(-1)!.key;
    const without = make(everything(), { without: new Set([chart]) });
    assert.doesNotMatch(without.html, /oa-picture:p4/);
    assert.match(without.html, /Up &lt;again&gt;/);
    assert.deepEqual(without.notes, [{ code: 'dropped', what: 'section', count: 1 }, { code: 'dropped', what: 'chart', count: 1 }, { code: 'kept_as_text', what: 'video', count: 1 }]);
    assert.deepEqual(all.notes, [{ code: 'dropped', what: 'section', count: 1 }, { code: 'kept_as_text', what: 'video', count: 1 }]);
    const gone = make([p([atom('media', { blob: 'blob/ffffffffffffffffffffffffffffffff', alt: 'Lost' })]), p([atom('media', { blob: PHOTO })])], { without: new Set([PHOTO.slice(5)]) });
    assert.deepEqual(gone.notes, [{ code: 'dropped', what: 'image', count: 2 }]);
    assert.match(gone.html, /^<section[^>]*><\/section>$/);
  });

  it('shows a video as its still picture and a link', () => {
    const video = [p([atom('media', { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', alt: 'Song' })])];
    const kept = make(video, { hasStill: () => true });
    assert.match(kept.html, /<a href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ"><img src="oa-picture:p1"[^>]*><\/a><br><a href="[^"]*"[^>]*>▶ Song<\/a>/);
    assert.deepEqual(kept.pictures[0]!.source, { kind: 'video', id: 'dQw4w9WgXcQ' });
    assert.match(make(video).html, /<p[^>]*><a [^>]*>▶ Song<\/a><\/p>/);
    const stored = [p([atom('media', { blob: PHOTO, mime: 'video/mp4', name: 'clip.mp4' })])];
    assert.match(make(stored).html, /<p[^>]*>▶ clip\.mp4<\/p>/);
    assert.match(make(stored, { videoAddress: () => 'https://site.test/_blob/1' }).html, /<a href="https:\/\/site\.test\/_blob\/1"[^>]*>▶ clip\.mp4<\/a>/);
  });

  it('opens each tab of several with its name', () => {
    const { html } = make([{ name: 'The plan', blocks: [p('A')] }, { name: 'Costs', blocks: [p('B')] }, { name: 'Dates', blocks: [h(2, 'Dates'), p('C')] }]);
    assert.deepEqual([...html.matchAll(/<h(\d)[^>]*>([^<]*)</g)].map(match => `${match[1]} ${match[2]}`), ['1 Costs', '2 Dates']);
  });

  it('takes the summary from the text, up to 120 characters', () => {
    assert.equal(articleDigest(sourceOf([h(1, 'The plan'), h(2, 'Why'), p([...words('We  need '), ...words('it', { bold: true }), atom('footnote', { footnote: 1 }), ...words('.')]), code('no()'), box('list', [box('listItem', [p('First')])])])), 'We need it. First');
    assert.equal(articleDigest(sourceOf([h(1, 'The plan'), h(2, 'Why'), h(2, 'How')])), 'Why How');
    assert.equal(articleDigest(sourceOf([h(1, 'The plan')])), '');
    const long = articleDigest(sourceOf([p('word '.repeat(60))]));
    assert.ok(long.length <= 120 && long.endsWith(' word…'), long);
    const han = articleDigest(sourceOf([p('𠮷'.repeat(200))]));
    assert.ok(han.length <= 120 && !/[\ud800-\udbff]…/.test(han), han);
  });

  it('counts the characters a reader sees', () => {
    assert.equal(make([p('a<b & "c"'), p('𠮷吉')]).characters, 11);
  });

  it('lists the uploads a cover can be picked from, each once', () => {
    const blocks = [p([atom('media', { blob: PHOTO, alt: 'One', dims: { w: 10, h: 5 } }), atom('media', { blob: PHOTO }), atom('media', { blob: DRAWN }), atom('media', { src: 'https://youtu.be/dQw4w9WgXcQ' })])];
    assert.deepEqual(articleUploads(sourceOf(blocks)), [{ ref: PHOTO, alt: 'One', w: 10, h: 5 }]);
  });
});
