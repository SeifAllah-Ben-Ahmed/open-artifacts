/**
 * Runs a {@link Gesture} from a press on an overlay handle. Handles opt out
 * of the surface's press routing (`data-no-pan`), so they capture their own
 * pointer and route its moves and release here; Escape cancels. A handle
 * that goes away under the press (its item was locked or deleted, another
 * tool was taken) leaves the pointer to the surface, so the release still
 * ends the gesture. An abort signal ends the gesture where it is, without
 * its release or cancel (crop mode ending because someone else changed the
 * picture).
 */

import { edgeScroller } from '../tools/edge-scroll.ts';
import { sampleOf, type Gesture, type PointerSample } from '../tools/gesture.ts';

/** The board surface around a node. */
export function surfaceOf(node: Element): HTMLElement | null {
  return node.closest<HTMLElement>('.wb-surface');
}

/** A pointer sample for a press on an overlay node (`null` outside the surface). */
export function overlaySample(event: PointerEvent, node: Element): PointerSample | null {
  const surface = surfaceOf(node);
  return surface ? sampleOf(event, surface) : null;
}

/**
 * Starts driving `start(sample)`'s gesture from a handle press: captures
 * the pointer on `handle` and routes the rest of the press to the gesture,
 * until `signal` (if any) aborts it.
 */
export function driveFromHandle(event: PointerEvent, handle: Element, start: (sample: PointerSample) => Gesture | null, signal?: AbortSignal): void {
  if (event.button !== 0 || signal?.aborted) return;
  const surface = surfaceOf(handle);
  if (!surface) return;
  const gesture = start(sampleOf(event, surface));
  event.preventDefault();
  event.stopPropagation();
  if (!gesture) return;
  const pointerId = event.pointerId;
  const capture = (node: Element): void => {
    try {
      node.setPointerCapture(pointerId);
    } catch {
      /* synthetic events cannot be captured */
    }
  };
  capture(handle);
  // The page hears the pointer wherever it is: on the handle, or on the surface once the handle is gone.
  const page = handle.ownerDocument;
  let done = false;
  const edges = edgeScroller(surface, gesture, event);
  const stop = (): void => {
    done = true;
    edges.stop();
    page.removeEventListener('pointermove', onMove, { capture: true });
    page.removeEventListener('pointerup', onUp, { capture: true });
    page.removeEventListener('pointercancel', onCancel, { capture: true });
    page.removeEventListener('lostpointercapture', onLost, { capture: true });
    window.removeEventListener('keydown', onKey, { capture: true });
    signal?.removeEventListener('abort', onAbort);
  };
  const onMove = (move: PointerEvent): void => {
    if (done || move.pointerId !== pointerId) return;
    if (move.pointerType === 'mouse' && move.buttons === 0) return onUp(move);
    edges.track(move);
    const events = typeof move.getCoalescedEvents === 'function' ? move.getCoalescedEvents() : [];
    for (const each of events.length ? events : [move]) gesture.move?.(sampleOf(each, surface));
  };
  const onUp = (up: PointerEvent): void => {
    if (done || up.pointerId !== pointerId) return;
    stop();
    gesture.up?.(sampleOf(up, surface));
  };
  const onCancel = (cancel: PointerEvent): void => {
    if (done || cancel.pointerId !== pointerId) return;
    stop();
    gesture.cancel?.();
  };
  const onLost = (lost: PointerEvent): void => {
    if (done || lost.pointerId !== pointerId) return;
    if (handle.isConnected || !surface.isConnected) onCancel(lost);
    else capture(surface);
  };
  const onAbort = (): void => {
    if (done) return;
    stop();
    try {
      for (const node of [handle, surface]) if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    } catch {
      /* already released */
    }
  };
  const onKey = (key: KeyboardEvent): void => {
    if (done || key.key !== 'Escape') return;
    key.stopPropagation();
    stop();
    gesture.cancel?.();
  };
  page.addEventListener('pointermove', onMove, { capture: true });
  page.addEventListener('pointerup', onUp, { capture: true });
  page.addEventListener('pointercancel', onCancel, { capture: true });
  page.addEventListener('lostpointercapture', onLost, { capture: true });
  window.addEventListener('keydown', onKey, { capture: true });
  signal?.addEventListener('abort', onAbort, { once: true });
}
