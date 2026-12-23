/**
 * A doc, or one tab of it, as an article in a folder: `article.json` (`SendArticle`), its HTML once more as
 * `article.html`, and `pictures/`, each as the service that takes it asks. And the facts a send form shows. The article
 * itself is docs-core's (`article.ts`); here its pictures get their files.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type ArticlePicture, articleDigest, articleUploads, type ExportSource, imageInfo, needsMaking, renderArticle } from '@openartifactsai/docs-core';
import type { ArticleOptions, SendArticle, SendArticlePicture, SendDocFacts } from '@openartifactsai/protocol/send';
import type { WorkspaceDirectory } from '@openartifactsai/protocol/workspace-files';
import { extensionOf } from '../http.ts';
import type { DocPerson } from './calls.ts';
import { articleSourceOf } from './export.ts';
import { stillsOf } from './stills.ts';
import type { DocStore } from './store.ts';
import { fitPictures, type PictureSource } from './visual-png.ts';

export interface ArticleExport extends ArticleOptions {
  tab?: string | undefined;
  /** The article's title, when it is not the doc's: a first heading that says the same is left out of the text. */
  title?: string | undefined;
}

const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** The options of an `article` export as an action's arguments give them, or what is wrong with them. */
export function articleOptionsOf(args: Record<string, unknown>): ArticleOptions | string {
  const links = args.links ?? 'keep';
  if (links !== 'keep' && links !== 'notes') return 'links is notes or keep.';
  const given = (args.pictures ?? {}) as { types?: unknown; maxBytes?: unknown; maxWidth?: unknown };
  if (typeof given !== 'object' || Array.isArray(given)) return 'pictures is {types, maxBytes?, maxWidth?}.';
  const types = given.types ?? ['image/png', 'image/jpeg'];
  // An article always has a type a picture can be made into.
  if (!Array.isArray(types) || !types.every(type => PICTURE_TYPES.includes(type as string)) || !types.some(type => type === 'image/png' || type === 'image/jpeg')) {
    return `pictures.types is a list of ${PICTURE_TYPES.join(', ')}, with image/png or image/jpeg in it.`;
  }
  for (const key of ['maxBytes', 'maxWidth'] as const) if (given[key] !== undefined && !positive(given[key])) return `pictures.${key} is a number above 0.`;
  return {
    links,
    pictures: { types: types as string[], ...(positive(given.maxBytes) ? { maxBytes: given.maxBytes } : {}), ...(positive(given.maxWidth) ? { maxWidth: given.maxWidth } : {}) },
  };
}

function bytesOf(picture: ArticlePicture, source: ExportSource): Uint8Array | null {
  switch (picture.source.kind) {
    case 'svg':
      return Buffer.from(picture.source.svg);
    case 'blob':
      return source.blob?.(picture.source.ref) ?? null;
    case 'video':
      return source.still?.(picture.source.id) ?? null;
  }
}

/** A picture's bytes with what is needed to draw it; one with no bytes is drawn as nothing and left out. */
function sourceOf(picture: ArticlePicture, source: ExportSource): PictureSource {
  return { bytes: bytesOf(picture, source) ?? new Uint8Array(), mime: picture.mime, w: picture.w / (picture.crop?.w ?? 1), h: picture.h / (picture.crop?.h ?? 1), ...(picture.crop ? { crop: picture.crop } : {}) };
}

/**
 * Writes the article into `out` and answers what `article.json` holds. A picture that could not be made (no Chrome on
 * this computer, or none may start: `allowBrowser`) is left out of the text and counted in `notes`.
 */
export async function exportArticle(store: DocStore, person: DocPerson, request: ArticleExport, out: string, options: { allowBrowser?: boolean; workspace?: WorkspaceDirectory | undefined } = {}): Promise<SendArticle> {
  const { source, names } = articleSourceOf(store, person, request.tab, request.title);
  const stills = await stillsOf(source.tabs);
  source.still = id => stills.get(id) ?? null;
  const first = renderArticle(source, { links: request.links, names });
  const fitted = await fitPictures(first.pictures.map(picture => sourceOf(picture, source)), request.pictures, options.allowBrowser ?? true);
  const files = new Map(first.pictures.map((picture, index) => [picture.key, fitted[index] ?? null]));
  const without = new Set([...files].filter(([, file]) => !file).map(([key]) => key));
  const article = without.size ? renderArticle(source, { links: request.links, names, without }) : first;

  const into = (name: string) => options.workspace?.resolve(path.join(out, name)) ?? path.join(out, name);
  fs.mkdirSync(into('pictures'), { recursive: true });
  const pictures = article.pictures.map((picture): SendArticlePicture => {
    const { bytes, mime, w, h } = files.get(picture.key)!;
    const file = `pictures/${picture.name}.${extensionOf(mime)}`;
    fs.writeFileSync(into(file), bytes);
    return { name: picture.name, key: picture.key, file, mime, bytes: bytes.length, alt: picture.alt, w, h };
  });
  const { title, digest, language, html, characters, notes } = article;
  const made: SendArticle = { v: 1, title, digest, language, html, characters, pictures, notes };
  fs.writeFileSync(into('article.html'), html);
  fs.writeFileSync(into('article.json'), `${JSON.stringify(made, null, 2)}\n`);
  return made;
}

/**
 * Only the pictures a reader's page can't use as they are (charts, diagrams, SVG uploads, crops), each into `folder` as
 * `<key>.png`: what a copy of the doc on the web needs beside its files. One that is there already is not made again,
 * so a doc whose pictures did not change starts no Chrome. Answers those it could make.
 */
export async function makeArticlePictures(store: DocStore, person: DocPerson, tab: string | undefined, folder: string, options: { allowBrowser?: boolean; workspace?: WorkspaceDirectory | undefined } = {}): Promise<SendArticlePicture[]> {
  const { source, names } = articleSourceOf(store, person, tab);
  // A video's still picture has an address of its own.
  const wanted = renderArticle(source, { links: 'keep', names, hasStill: () => false }).pictures.filter(needsMaking);
  const into = (name: string) => options.workspace?.resolve(path.join(folder, name)) ?? path.join(folder, name);
  const madeBefore = (key: string): Buffer | null => {
    try {
      const bytes = fs.readFileSync(into(`${key}.png`));
      return imageInfo(bytes)?.mime === 'image/png' ? bytes : null;
    } catch {
      return null;
    }
  };
  const found = wanted.map(picture => madeBefore(picture.key));
  const missing = wanted.filter((_, index) => !found[index]);
  const made = new Map<string, Buffer>();
  if (missing.length) {
    const fitted = await fitPictures(missing.map(picture => sourceOf(picture, source)), { types: ['image/png'] }, options.allowBrowser ?? true);
    for (const [index, { key }] of missing.entries()) {
      const bytes = fitted[index]?.bytes;
      if (!bytes) continue;
      fs.mkdirSync(into('.'), { recursive: true });
      // Another share may be making the same picture: the file is whole from the moment it has its name.
      const part = into(`${key}.${randomBytes(4).toString('hex')}.tmp`);
      fs.writeFileSync(part, bytes);
      try {
        fs.renameSync(part, into(`${key}.png`));
      } catch (error) {
        // Windows: the other share has it, and is reading it.
        fs.rmSync(part, { force: true });
        if (!madeBefore(key)) throw error;
      }
      made.set(key, bytes);
    }
  }
  return wanted.flatMap(({ name, key, alt }, index): SendArticlePicture[] => {
    const bytes = found[index] ?? made.get(key);
    if (!bytes) return [];
    const { width = 0, height = 0 } = imageInfo(bytes) ?? {};
    return [{ name, key, file: `${key}.png`, mime: 'image/png', bytes: bytes.length, alt, w: width, h: height }];
  });
}

/** What a send form shows of the doc, or of one tab of it. */
export function docFacts(store: DocStore, person: DocPerson, tab: string | undefined): SendDocFacts {
  const { source, names } = articleSourceOf(store, person, tab);
  const ids = store.tabIds();
  return {
    title: source.title,
    digest: articleDigest(source, names),
    tabs: ids.length > 1 ? ids.map(id => ({ id, name: store.tab(id).name })) : [],
    ...(ids.length === 1 ? { only: ids[0]! } : {}),
    pictures: articleUploads(source),
  };
}
