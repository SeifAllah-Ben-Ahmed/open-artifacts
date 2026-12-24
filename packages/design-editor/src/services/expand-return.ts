/**
 * Puts the keyboard back on the button that filled the window with an
 * artboard, once that closes (lib/expand-return.ts says when), and pans so
 * its title shows.
 */

import { givesFocusBack, returnTargets, type Opener } from '../lib/expand-return.ts';
import { useDocument } from '../state/document.ts';
import { useView } from '../state/view.ts';
import { boardTitleRect, revealRect } from './viewport.ts';

let opener: Opener | null = null;

/** Call as an artboard is about to fill the window. */
export function noteExpandOpener(path: string, keyboard: boolean): void {
  opener = { path, keyboard: keyboard || Boolean(document.activeElement?.closest('[role="menu"]')) };
}

export function startExpandReturn(): void {
  useView.subscribe((view, before) => {
    if (before.mode !== 'focused' || view.mode === 'focused' || !before.focused) return;
    giveBack(before.focused);
  });
}

function giveBack(viewed: string): void {
  const from = opener;
  opener = null;
  // Two frames: the canvas has drawn its titles by then.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const view = useView.getState();
    const closing = { opener: from, touch: matchMedia('(pointer: coarse)').matches, toScreen: view.screen !== null || view.screenBehind !== null };
    if (view.mode !== 'canvas') return;
    // Escape pressed inside the artboard leaves the keyboard in its frame.
    if (document.activeElement?.tagName === 'IFRAME') {
      (document.activeElement as HTMLElement).blur();
      window.focus();
    }
    if (!givesFocusBack(closing)) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    for (const path of returnTargets(from, viewed)) {
      const button = document.querySelector<HTMLElement>(`[data-board-title="${CSS.escape(path)}"] [data-board-action="expand"]`);
      if (!button) continue;
      button.focus({ preventScroll: true });
      if (document.activeElement !== button) continue;
      const entry = useDocument.getState().canvas.boards[path];
      if (entry && button.matches(':focus-visible')) requestAnimationFrame(() => revealRect(boardTitleRect(entry, useView.getState().camera.zoom)));
      return;
    }
  }));
}
