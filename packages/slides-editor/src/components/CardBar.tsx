/** Over a live link card while the person works in it. */

import { useEffect, useReducer } from 'react';
import { nodeAt } from '@openartifactsai/slides-core';
import { cardEditsOriginal } from '@openartifactsai/editor-kit/card-in-use';
import { CardInUseBar } from '@openartifactsai/editor-kit/react';
import { uiText } from '../i18n/locale.ts';
import { leaveCard, useCardInUse } from '../services/card-in-use.ts';
import { canComment, elementAnchor, requestAnchoredComment, useComments } from '../services/comments.ts';
import { useLinkedCards } from '../services/linked-artifacts.ts';
import { useDeck } from '../state/deck.ts';
import { useView } from '../state/view.ts';

const BAR_SPACE = 48;

export function CardBar() {
  const frame = useCardInUse((s) => s.frame);
  const path = useView((s) => s.selection[0]);
  const current = useView((s) => s.current);
  const slide = useDeck((s) => (current ? s.slides[current]?.slide : undefined));
  const node = frame && slide && path ? nodeAt(slide, path) : undefined;
  const card = node?.kind === 'box' ? node.artifact : undefined;
  const info = useLinkedCards((s) => (card ? s.known.get(card.href) : undefined));
  const comments = useComments((s) => s.available) && canComment();
  const [, moved] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!frame) return;
    window.addEventListener('resize', moved);
    window.addEventListener('scroll', moved, true);
    return () => {
      window.removeEventListener('resize', moved);
      window.removeEventListener('scroll', moved, true);
    };
  }, [frame]);
  if (!frame || !card || !slide || !path) return null;
  const box = frame.getBoundingClientRect();
  const top = box.top - BAR_SPACE >= 8 ? box.top - BAR_SPACE : Math.min(box.bottom + 8, window.innerHeight - BAR_SPACE);
  return (
    <CardInUseBar
      type={info?.type}
      edits={info !== undefined && cardEditsOriginal(info.type, new URL(card.href, location.href).hash)}
      words={{ bar: uiText('Link card actions'), edits: uiText('Edits change the original'), comment: uiText('Comment'), commentTip: uiText('Comment on this link card'), done: uiText('Done') }}
      onComment={comments ? () => requestAnchoredComment(elementAnchor(slide, path)) : undefined}
      onDone={leaveCard}
      className="fixed z-20 -translate-x-1/2"
      style={{ left: box.left + box.width / 2, top }}
    />
  );
}
