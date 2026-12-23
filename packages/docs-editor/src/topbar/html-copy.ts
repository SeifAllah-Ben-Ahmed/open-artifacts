/**
 * What Copy HTML puts on the clipboard: the tab as an article other editors take (`renderArticle`), its pictures at
 * addresses anyone can open. It needs a page that has a public address itself: a site's or a shared snapshot's, never
 * one served on this computer. Pure.
 */
import { type ArticlePicture, type ExportSource, needsMaking, placeArticlePictures, plainTextFile, renderArticle, videoStills } from '@openartifactsai/docs-core';
import { mayExportHere } from '@openartifactsai/editor-kit';
import { isPrivateNetworkHostName } from '@openartifactsai/protocol/network';
import type { DownloadsCapability, Viewer } from '@openartifactsai/runtime';
import { uiFormat, uiText } from '@openartifactsai/ui/language';

/** Who looks at the page, where, and what its host says about exports. */
export interface CopyPlace {
  viewer: Pick<Viewer, 'kind' | 'role'>;
  downloads: DownloadsCapability | null;
  address: Pick<Location, 'protocol' | 'hostname'>;
}

/** On a site (only a site names what kind of viewer someone is) at an address other sites can load pictures from. */
const isPublicSite = ({ viewer, address }: CopyPlace): boolean => viewer.kind !== undefined && address.protocol === 'https:' && !isPrivateNetworkHostName(address.hostname);

/**
 * Whether the page may be a shared snapshot's: one with no site behind it to ask about exports, so its `downloads` is
 * the closed stand-in, which never changes its answer. What may be copied is then in the manifest beside its files.
 */
export const mayBeSnapshot = (place: CopyPlace): boolean => isPublicSite(place) && place.downloads?.allowed === false && !place.downloads.onPermission;

/** Whether Copy HTML is offered. `snapshot`: the bitmaps the snapshot carries, or null where there is none to copy. */
export const offersCopy = (place: CopyPlace, snapshot: ReadonlySet<string> | null): boolean =>
  isPublicSite(place) && (snapshot !== null || (place.downloads?.allowed !== false && mayExportHere(place.viewer.role, place.downloads)));

/** Where a snapshot's content origin says what it holds. */
export const SHARE_MANIFEST = '/_share/manifest.json';

/**
 * The bitmaps a shared snapshot carries, by key, from its manifest; null when that is no snapshot's, or its owner does
 * not allow copies.
 */
export function sharedPictures(manifest: unknown): ReadonlySet<string> | null {
  const { allow_copy, files } = (manifest ?? {}) as { allow_copy?: unknown; files?: unknown };
  if (allow_copy !== true || !Array.isArray(files)) return null;
  return new Set(files.flatMap((file: { path?: unknown } | null) => /^_pictures\/([0-9a-f]{32})\.png$/.exec(String(file?.path))?.[1] ?? []));
}

export const sharedPictureAddress = (key: string, page: string): string => new URL(`/_pictures/${key}.png`, page).href;

const uploadAddress = (ref: string, page: string): string => new URL(`/_blob/${ref.replace(/^blob\//, '')}`, page).href;

export interface HtmlCopy {
  html: string;
  /** The same words as plain text. */
  text: string;
  /** How many pictures and charts are not in it. */
  left: number;
  /** Some of those are there, but no bitmap of them could be had. */
  unmade: boolean;
}

/**
 * The copy of `source`, shown at `page`. `make` answers the addresses of the pictures a bitmap has to be made of
 * (charts, SVGs, crops), by key; one it leaves out is left out of the copy and counted.
 */
export async function copyOf(source: ExportSource, page: string, make: (pictures: ArticlePicture[]) => Promise<ReadonlyMap<string, string>>): Promise<HtmlCopy> {
  const options = { links: 'keep', hasStill: () => true, videoAddress: (ref: string) => uploadAddress(ref, page) } as const;
  // A copy is all the tab says: a first heading that is the title stays.
  const untitled = { ...source, title: '' };
  const whole = renderArticle(untitled, options);
  const wanted = whole.pictures.filter(needsMaking);
  const made = wanted.length ? await make(wanted) : new Map<string, string>();
  const without = new Set(wanted.flatMap(({ key }) => (made.has(key) ? [] : [key])));
  const article = without.size ? renderArticle(untitled, { ...options, without }) : whole;
  const addressOf = ({ key, source: from }: ArticlePicture): string => made.get(key) ?? (from.kind === 'video' ? videoStills(from.id)[1] : from.kind === 'blob' ? uploadAddress(from.ref, page) : '');
  const addresses = new Map(article.pictures.map(picture => [picture.name, addressOf(picture)]));
  return {
    html: placeArticlePictures(article.html, name => addresses.get(name) ?? ''),
    text: plainTextFile(source),
    left: article.notes.reduce((sum, { what, count }) => (what === 'image' || what === 'chart' ? sum + count : sum), 0),
    unmade: without.size > 0,
  };
}

// ---- words ----------------------------------------------------------------------------------------------------------

export const COPY_HTML = uiText('Copy HTML');
/** Said wherever Copy HTML is offered: what it is for, and who can then see the pictures. */
export const COPY_HTML_ABOUT = uiText('To paste into another editor. Anyone with a picture’s link can open that picture.');
export const COPYING_HTML = uiText('Copying HTML…');
export const HTML_COPIED = uiText('HTML copied');
export const HTML_READY = { title: uiText('The HTML is ready'), description: uiText('Its pictures took a while to make. Press Copy to put it on the clipboard.') };
export const COULDNT_COPY_HTML = uiText('Couldn’t copy the HTML');

/** Who could not make the missing pictures: someone who may not add to the doc, a snapshot without them, an editor. */
export type Copier = 'reader' | 'snapshot' | 'editor';

/** What the copy came without, and what to do about it; undefined when nothing is missing. */
export function leftOutText({ left, unmade }: Pick<HtmlCopy, 'left' | 'unmade'>, copier: Copier): string | undefined {
  if (!left) return undefined;
  if (unmade && copier === 'reader') {
    return left === 1
      ? uiText('1 image or chart was left out. Ask someone who can edit this document to copy it.')
      : uiFormat`${left} images or charts were left out. Ask someone who can edit this document to copy it.`;
  }
  if (unmade && copier === 'snapshot') {
    return left === 1 ? uiText('1 image or chart was left out: this shared copy has no picture of it.') : uiFormat`${left} images or charts were left out: this shared copy has no pictures of them.`;
  }
  return left === 1 ? uiText('1 image or chart couldn’t be copied and was left out.') : uiFormat`${left} images or charts couldn’t be copied and were left out.`;
}
