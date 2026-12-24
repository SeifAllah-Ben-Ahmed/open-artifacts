import { uiFormat, uiText } from '../i18n/locale.ts';
import { unopenableFormat, unopenableNotice } from '../lib/host-paste.ts';
import { escapeAttribute } from '@openartifactsai/dc';
import { toast } from '@openartifactsai/ui';
import { roomForNotes } from '../lib/canvas-room.ts';
import { canAddNotes } from './canvas-room.ts';
import { imageFile } from './image-file.ts';
import { addNote, edit } from './commands.ts';
import { useDocument } from '../state/document.ts';
import { session } from './session.ts';
import { isLockedObject } from '@openartifactsai/design-core';
import { refuseLocked } from './locks.ts';
import { sizeInBoard, stackedSpot } from '../lib/drop-layout.ts';
import { inMediaQueue } from './media-queue.ts';
import { useVideoUploads } from './videos.ts';

/** How many of the images show their picture while they upload; the rest hold an empty box. */
const PREVIEWS = 6;
const STEP = 24;

const couldNotAdd = (error: unknown): void => {
  toast.add({ title: uiText('Couldn\u2019t add the image.'), description: error instanceof Error ? error.message : String(error) });
};

/** Uploads dropped or pasted images and places them on the canvas or inside the target artboard. */
export async function placeImages(files: readonly File[], at: { x: number; y: number }, board?: string): Promise<void> {
  const { assets } = session();
  if (!assets) {
    toast.add({ title: uiText('Images cannot be added here'), description: uiText('This host does not accept uploads.') });
    return;
  }
  // Nothing is dropped into a locked artboard.
  if (board && isLockedObject(useDocument.getState().canvas.boards[board])) {
    refuseLocked();
    return;
  }
  // HEIC and TIFF pictures can't be drawn by the browser: they are named, not placed.
  const format = files.map(unopenableFormat).find((found) => found !== undefined);
  if (format) toast.add({ title: unopenableNotice(format) });
  const images = files.filter((file) => file.type.startsWith('image/') && !unopenableFormat(file));
  const canvas = useDocument.getState().canvas;
  const count = images.length;
  // An artboard whose file can't be read takes nothing, so nothing is uploaded for it.
  if (count && board && !useDocument.getState().boards[board]) {
    toast.add({ title: count > 1 ? uiText('Couldn\u2019t add these images.') : uiText('Couldn\u2019t add the image.') });
    return;
  }
  const allowed = board ? count : Math.min(count, roomForNotes(canvas));
  if (count && !allowed) {
    canAddNotes(canvas, count);
    return;
  }
  if (allowed < count) toast.add({ title: uiFormat`Placing ${allowed} of ${count} images. Delete some objects to make room for the rest.` });

  const read = await Promise.all(
    images.slice(0, allowed).map((file) =>
      inMediaQueue(() => imageFile(file)).then(
        (image) => ({ name: file.name, ...image }),
        (error: unknown) => {
          couldNotAdd(error);
          return null;
        },
      ),
    ),
  );
  const entry = board ? useDocument.getState().canvas.boards[board] : undefined;
  const stamp = Date.now();
  const pending = read.flatMap((image, index) => {
    if (!image) return [];
    let w: number, h: number, x: number, y: number;
    if (entry) {
      ({ w, h } = sizeInBoard(image.size, entry.w));
      ({ x, y } = stackedSpot({ x: at.x - entry.x, y: at.y - entry.y }, { w, h }, entry, index, read.length));
    } else {
      const scale = Math.min(1, 480 / Math.max(image.size.w, image.size.h));
      w = Math.max(1, Math.round(image.size.w * scale));
      h = Math.max(1, Math.round(image.size.h * scale));
      x = at.x + index * STEP;
      y = at.y + index * STEP;
    }
    const box = { id: `upload-${stamp}-${index}`, x: x + (entry?.x ?? 0), y: y + (entry?.y ?? 0), w, h, ...(index < PREVIEWS ? { preview: URL.createObjectURL(image.file) } : {}) };
    return [{ ...image, box, place: { x, y } }];
  });
  useVideoUploads.setState({ boxes: [...useVideoUploads.getState().boxes, ...pending.map((image) => image.box)] });
  const finished = (box: { id: string; preview?: string }): void => {
    useVideoUploads.setState({ boxes: useVideoUploads.getState().boxes.filter((other) => other.id !== box.id) });
    if (box.preview) URL.revokeObjectURL(box.preview);
  };

  try {
    for (const { name, file, box, place } of pending) {
      try {
        const record = await assets.upload(file, { name: file.name });
        const doc = useDocument.getState();
        if (doc.readOnly) return;
        const target = board && doc.canvas.boards[board];
        if (board && (!target || isLockedObject(target))) {
          toast.add({ title: uiText('The artboard changed while the image uploaded. Add the image again.') });
          return;
        }
        if (board) {
          const html = `<img src="${escapeAttribute(record.url)}" alt="${escapeAttribute(name)}" style="position:absolute;left:${place.x}px;top:${place.y}px;width:${box.w}px;height:${box.h}px;object-fit:contain">`;
          edit(board, { kind: 'insert', target: null, position: 'last-child', html }, { selectCreated: true });
        } else {
          addNote('image', place, { src: record.url, alt: name, w: box.w, h: box.h });
        }
      } catch (error) {
        couldNotAdd(error);
      } finally {
        finished(box);
      }
    }
  } finally {
    pending.forEach((image) => finished(image.box));
  }
}
