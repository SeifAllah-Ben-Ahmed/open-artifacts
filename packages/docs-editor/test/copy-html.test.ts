// Copy HTML: where it is offered, what it puts on the clipboard, and what it says about pictures it had to leave out.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ArticlePicture, Block, ExportSource } from '@openartifactsai/docs-core';
import type { DownloadsCapability } from '@openartifactsai/runtime';
import { type CopyPlace, copyOf, leftOutText, mayBeSnapshot, offersCopy, sharedPictureAddress, sharedPictures } from '../src/topbar/html-copy.ts';

const save = async () => ({});
const PUBLIC = { protocol: 'https:', hostname: 'art-1.docs.example.com' };
/** A site's `downloads`, which knows whether this person may export; and the stand-in of a page no site answers for. */
const site = (allowed?: boolean): DownloadsCapability => ({ save, browser: true, ...(allowed === undefined ? {} : { allowed, onPermission: () => () => undefined }) });
const closed: DownloadsCapability = { save, browser: true, allowed: false };
const at = (change: Partial<CopyPlace>): CopyPlace => ({ viewer: { kind: 'user', role: 'viewer' }, downloads: site(true), address: PUBLIC, ...change });

describe('where Copy HTML is offered', () => {
  it('on a site that lets the person export', () => {
    assert.equal(offersCopy(at({}), null), true);
    assert.equal(offersCopy(at({ downloads: site() }), null), true, 'a site whose Shell does not say yet');
    assert.equal(offersCopy(at({ viewer: { kind: 'user', role: 'owner' } }), null), true);
    assert.equal(offersCopy(at({ downloads: site(false) }), null), false, 'viewers may not export');
    assert.equal(offersCopy(at({ downloads: closed }), null), false, 'nobody could say');
    assert.equal(offersCopy(at({ downloads: null }), null), false);
  });

  it('never on this computer or a private network, whatever the address says', () => {
    // Only a site names what kind of viewer someone is: this computer's owner has none, on any address.
    assert.equal(offersCopy(at({ viewer: { role: 'owner' }, downloads: { save } }), null), false);
    for (const address of [
      { protocol: 'http:', hostname: 'docs.example.com' },
      { protocol: 'https:', hostname: 'localhost' },
      { protocol: 'https:', hostname: 'art-1.content.localhost' },
      { protocol: 'https:', hostname: '192.168.1.20' },
      { protocol: 'https:', hostname: 'nas.lan' },
      { protocol: 'https:', hostname: 'nas' },
    ]) {
      assert.equal(offersCopy(at({ address }), null), false, address.hostname);
      assert.equal(offersCopy(at({ address, downloads: closed }), new Set()), false, address.hostname);
      assert.equal(mayBeSnapshot(at({ address, downloads: closed })), false, address.hostname);
    }
  });

  it('on a snapshot whose owner allows copies', () => {
    const snapshot = at({ viewer: { kind: 'anonymous', role: 'viewer' }, downloads: closed });
    assert.equal(mayBeSnapshot(snapshot), true);
    assert.equal(mayBeSnapshot(at({ downloads: site(false) })), false, 'a site that says no is not asked for a manifest');
    assert.equal(offersCopy(snapshot, new Set()), true);
    assert.equal(offersCopy(snapshot, null), false);

    const key = 'a'.repeat(32);
    const files = [{ path: 'doc/doc.json' }, { path: `_pictures/${key}.png` }, { path: `_pictures/${key}.svg` }, { path: `x/_pictures/${key}.png` }, null, {}];
    assert.deepEqual(sharedPictures({ allow_copy: true, files }), new Set([key]));
    for (const manifest of [{ allow_copy: false, files }, { files }, { allow_copy: 'true', files }, { allow_copy: true }, null, 'x', []]) assert.equal(sharedPictures(manifest), null);
    assert.equal(sharedPictureAddress(key, 'https://a.example.net/_oa/v1/editors/docs/index.html?x=1'), `https://a.example.net/_pictures/${key}.png`);
  });
});

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>');
const photo = '1'.repeat(32);
const drawing = '2'.repeat(32);
const film = '3'.repeat(32);

let ids = 0;
const line = (inline: Block['inline']): Block => ({ id: `s.${++ids}`, type: 'paragraph', inline: inline! });
const say = (text: string, marks?: Record<string, unknown>) => [...text].map(ch => ({ id: `s.${++ids}`, ch, ...(marks ? { marks } : {}) }));
const media = (attrs: Record<string, unknown>) => ({ id: `s.${++ids}`, atom: 'media' as const, attrs });

const source = (blocks: Block[]): ExportSource => ({
  title: 'Plan',
  rev: 1,
  paper: 'a4',
  tabs: [{ id: 't', name: 'Tab 1', blocks }],
  enums: {},
  names: {},
  refs: {},
  blob: ref => ({ [`blob/${photo}`]: PNG, [`blob/${drawing}`]: SVG })[ref] ?? null,
  visual: ref => (ref === 'node/sales' ? { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"/>', title: 'Sales', width: 80, height: 40 } : null),
  fonts: { headings: 'serif', text: 'sans' },
  language: 'en',
});
const doc = () =>
  source([
    { ...line(say('Plan') as Block['inline']), attrs: { heading: 1 } },
    line([...say('See '), ...say('the site', { link: 'https://example.org/a?b=1&c=2' })] as Block['inline']),
    line([media({ blob: `blob/${photo}`, alt: 'Photo' }), media({ blob: `blob/${photo}`, alt: 'Part', dims: { w: 100, h: 100 }, crop: { x: 0, y: 0, w: 0.5, h: 1 } }), media({ blob: `blob/${drawing}`, alt: 'Drawn' })] as Block['inline']),
    line([media({ blob: `blob/${film}`, mime: 'video/mp4', name: 'tour.mp4' })] as Block['inline']),
    { id: `s.${++ids}`, type: 'embed', attrs: { ref: 'node/sales' } },
  ]);
const PAGE = 'https://art-1.docs.example.com/docs/v1.token/?tab=t#x';
const images = (html: string) => [...html.matchAll(/<img [^>]*src="([^"]*)"/g)].map(match => match[1]!);

describe('what is copied', () => {
  it('is the whole tab, its links kept, every picture at an absolute address', async () => {
    let asked: ArticlePicture[] = [];
    const copy = await copyOf(doc(), PAGE, async pictures => {
      asked = pictures;
      return new Map(pictures.map(({ key }) => [key, `https://art-1.docs.example.com/_blob/${key}`]));
    });
    assert.deepEqual(asked.map(({ alt }) => alt), ['Part', 'Drawn', 'Sales'], 'only what is no bitmap yet is made');
    assert.deepEqual(images(copy.html), [`https://art-1.docs.example.com/_blob/${photo}`, ...asked.map(({ key }) => `https://art-1.docs.example.com/_blob/${key}`)]);
    assert.doesNotMatch(copy.html, /data:|oa-picture:|v1\.token/);
    assert.match(copy.html, /<a href="https:\/\/example\.org\/a\?b=1&amp;c=2"/);
    assert.ok(copy.html.includes(`<a href="https://art-1.docs.example.com/_blob/${film}"`), 'a video goes along as a link');
    assert.match(copy.html, /<h1[^>]*>Plan<\/h1>/, 'its title too');
    assert.match(copy.text, /^Plan\n\nSee the site/);
    assert.deepEqual([copy.left, copy.unmade], [0, false]);
  });

  it('leaves out and counts the pictures nobody could make', async () => {
    const none = await copyOf(doc(), PAGE, async () => new Map());
    assert.deepEqual(images(none.html), [`https://art-1.docs.example.com/_blob/${photo}`]);
    assert.deepEqual([none.left, none.unmade], [3, true]);
    const some = await copyOf(doc(), PAGE, async ([first]) => new Map([[first!.key, 'https://a.example/1.png']]));
    assert.equal(some.left, 2);
    assert.equal(images(some.html).length, 2);

    const gone = await copyOf({ ...doc(), blob: () => null }, PAGE, async pictures => new Map(pictures.map(({ key }) => [key, 'https://a.example/1.png'])));
    assert.deepEqual([gone.left, gone.unmade], [3, false]);
  });

  it('asks nobody when every picture is a bitmap', async () => {
    const copy = await copyOf(source([line([media({ blob: `blob/${photo}`, alt: 'Photo' })] as Block['inline'])]), PAGE, () => assert.fail('nothing to make'));
    assert.equal(images(copy.html).length, 1);
  });

  it('says how many are missing and who can copy them', () => {
    assert.equal(leftOutText({ left: 0, unmade: false }, 'reader'), undefined);
    assert.equal(leftOutText({ left: 1, unmade: true }, 'reader'), '1 image or chart was left out. Ask someone who can edit this document to copy it.');
    assert.equal(leftOutText({ left: 3, unmade: true }, 'reader'), '3 images or charts were left out. Ask someone who can edit this document to copy it.');
    assert.equal(leftOutText({ left: 2, unmade: true }, 'snapshot'), '2 images or charts were left out: this shared copy has no pictures of them.');
    assert.equal(leftOutText({ left: 2, unmade: true }, 'editor'), '2 images or charts couldn’t be copied and were left out.');
    // Files the doc no longer has: an editor could not copy them either.
    assert.equal(leftOutText({ left: 2, unmade: false }, 'reader'), '2 images or charts couldn’t be copied and were left out.');
  });
});
