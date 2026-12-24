/** A live local view is only mounted on the stage or in a show. The ordinary
 * slide content remains available for print, export and disconnected hosts. */
import { useState, type ReactNode } from 'react';
import { ArrowUpRight, File, Link } from 'lucide-react';
import { samePath, type ArtifactCard, type NodePath } from '@openartifactsai/slides-core';
import { useCardPart } from '@openartifactsai/editor-kit/react';
import { uiText } from '../i18n/locale.ts';
import { cardDestination } from '../lib/cards.ts';
import { cardHost, useLinkedCards } from '../services/linked-artifacts.ts';
import { useView } from '../state/view.ts';
import { useDeck } from '../state/deck.ts';

interface Props {
  path: NodePath;
  card: ArtifactCard;
  presenting: boolean;
  allowFrame: boolean;
  children: ReactNode;
}

export function LinkedCard({ path, card, presenting, allowFrame, children }: Props): ReactNode {
  const info = useLinkedCards(s => s.known.get(card.href));
  const selected = useView(s => !s.textEdit && s.selection.length === 1 && samePath(path, s.selection[0]!));
  const readOnly = useDeck(s => s.readOnly);
  const target = cardDestination(card, cardHost(presenting || readOnly), info);
  const [missing, failed] = useState<string>();
  const frame = allowFrame && card.live ? target?.frame : undefined;
  const part = useCardPart(frame ?? null);
  if (!info || !target) return children;
  const usable = presenting || selected || readOnly;
  if (frame && missing !== frame) {
    return (
      <>
        <iframe
          ref={part.ref}
          data-open-artifacts-card={target.editable ? 'edit' : 'read'} title={card.call || info.title}
          src={frame} referrerPolicy="no-referrer" tabIndex={usable && !part.missing ? 0 : -1}
          onError={() => failed(frame)}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0,
            borderRadius: 'inherit', background: 'white', pointerEvents: usable ? 'auto' : 'none',
            visibility: part.missing ? 'hidden' : undefined }}
        />
        {part.missing ? (
          <div data-part-missing="" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, textAlign: 'center', fontSize: 30 }}>
            <span role="status">{uiText('This part can\u2019t be found.')}</span>
            <a href={target.href} target="_blank" rel="noopener noreferrer" style={{ pointerEvents: 'auto', color: 'inherit', fontWeight: 600 }}
              onClick={event => event.stopPropagation()}>
              {uiText('Open')}
            </a>
          </div>
        ) : null}
      </>
    );
  }
  if (card.live) return children;
  return (
    <a href={target.href} target="_blank" rel="noopener noreferrer" tabIndex={usable ? 0 : -1}
      data-open-artifacts-card="link" aria-label={card.call}
      onClick={event => { if (!presenting && !readOnly && !event.metaKey && !event.ctrlKey) event.preventDefault(); event.stopPropagation(); }}
      style={{ display: 'flex', alignItems: 'center', gap: 20, overflow: 'hidden', textDecoration: 'none', color: 'inherit' }}>
      <span style={{ flexShrink: 0 }}>{presenting ? <File size={38} /> : <Link size={38} />}</span>
      <span style={{ minWidth: 0, flex: 1, lineHeight: '1.15' }}>
        <strong style={{ display: 'block', fontSize: 30, textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden' }}>{info.title}</strong>
        <span style={{ display: 'block', fontSize: 22, opacity: 0.75, textTransform: 'capitalize' }}>{info.type}</span>
      </span>
      <ArrowUpRight size={30} />
    </a>
  );
}
