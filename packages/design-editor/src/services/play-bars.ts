/** Connects the resting bars (lib/play-bars.ts) to the stores, the pointer and the keyboard. */

import { useEffect, useRef, useState } from 'react';
import { barsMayRest, restBars, type BarsRest } from '../lib/play-bars.ts';
import { useDocument } from '../state/document.ts';
import { useFullScreen } from '../state/full-screen.ts';
import { useView } from '../state/view.ts';
import { useComments } from './comments.ts';
import { useEmbed } from './embed-surface.ts';
import { onScreenPointerMove, popupOpen } from './full-screen.ts';

const TOP = '[data-play-bar="top"]';
const FOOT = '[data-play-bar="foot"]';
const BARS = `${TOP}, ${FOOT}`;

const bars = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(BARS)];

function overBars(y: number): boolean {
  return bars().some((bar) => {
    const { top, bottom, height } = bar.getBoundingClientRect();
    return height > 0 && (bar.matches(TOP) ? y < bottom : y >= top);
  });
}

function letGo(): void {
  const focused = document.activeElement;
  if (document.hasFocus() && focused instanceof HTMLElement && focused.closest(BARS)) focused.blur();
}

/** Whether the bars are out of the way now, and what brings them back by hand. */
export function usePlayBars(): { away: boolean; reach(): void } {
  const [hovers] = useState(() => !matchMedia('(hover: none)').matches);
  const playing = useView((s) => s.mode === 'canvas' && s.screen !== null && s.playing === s.screen.file);
  const fit = useView((s) => s.screen?.fit === true);
  const file = useView((s) => s.screen?.file ?? null);
  const still = useDocument((s) => file !== null && s.canvas.boards[file]?.is_interactive !== true);
  const fullScreen = useFullScreen((s) => s.state !== 'off');
  const embedded = useEmbed((s) => s.surface !== 'full');
  const commenting = useComments((s) => s.on && s.available);
  const rests = barsMayRest({ playing, stillInFit: still && fit, fullScreen, embedded, commenting, hovers });

  const [away, setAway] = useState(false);
  const rest = useRef<BarsRest | null>(null);
  useEffect(() => {
    const machine = restBars({
      overBars,
      inUse: () => popupOpen() || bars().some((bar) => bar.matches(':hover, :has(:focus-visible)')),
      letGo,
      changed: setAway,
    });
    rest.current = machine;
    const listening = new AbortController();
    const { signal } = listening;
    window.addEventListener('pointermove', (event) => machine.pointer(event.clientY), { signal, passive: true });
    document.documentElement.addEventListener('pointerleave', () => machine.pointer(null), { signal });
    window.addEventListener('focusin', (event) => {
      if (event.target instanceof Element && event.target.closest(BARS) && event.target.matches(':focus-visible')) machine.reached();
    }, { signal });
    signal.addEventListener('abort', onScreenPointerMove((y) => machine.pointer(y)));
    return () => {
      listening.abort();
      machine.stop();
      rest.current = null;
    };
  }, []);
  useEffect(() => rest.current?.allow(rests), [rests]);

  return { away: rests && away, reach: () => rest.current?.reached() };
}
