/**
 * The library asks its own window for a clean view of the chosen or first visible artboard; a chat card's picture names
 * the artboard it wants (`detail.board`).
 */
import { useEffect, useState } from 'react';
import { useDocument } from '../state/document.ts';
import { useView } from '../state/view.ts';
import { shownOnCanvas } from '../lib/prototype-screens.ts';
import { BoardFrame } from './BoardFrame.tsx';

export function useThumbnail() {
  const page = useView(s => s.page);
  const screen = useView(s => s.screen?.file ?? null);
  const [board, setBoard] = useState<string>();
  const path = useDocument(({ canvas }) => board ?? canvas.cover ?? shownOnCanvas(canvas, page, screen).boards[0]);
  const [requested, request] = useState(false);
  useEffect(() => {
    if (!path) return;
    const show = (event: Event) => {
      const named: unknown = (event as CustomEvent<{ board?: unknown } | null>).detail?.board;
      if (typeof named === 'string' && Object.hasOwn(useDocument.getState().canvas.boards, named)) setBoard(named);
      request(true);
    };
    document.addEventListener('showthumbnailframe', show, true);
    return () => document.removeEventListener('showthumbnailframe', show, true);
  }, [path]);
  return { path, requested };
}

export function Thumbnail({ path }: { path: string }) {
  const entry = useDocument(s => s.canvas.boards[path]);
  const ready = useView(s => s.frames[path]?.booted);
  if (!entry) return null;
  const scale = Math.min(innerWidth / entry.w, innerHeight / entry.h);
  return (
    <div data-design-cover={ready ? 'ready' : 'loading'} style={{ width: entry.w, height: entry.h, transformOrigin: '0 0', transform: `scale(${scale})` }}>
      <BoardFrame path={path} width={entry.w} height={entry.h} mode="static" interactive={false} tabSkips />
    </div>
  );
}
