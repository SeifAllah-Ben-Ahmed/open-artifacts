/**
 * "Turn into" in the Share panel: the other types that make artifacts here. Picking one asks the agent for a new artifact
 * of that type with this one's content; this one stays as it is.
 */

import { TypeIcon } from '@openartifactsai/library-page';
import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, errorText } from '../../../lib/api.ts';
import { t } from '../../../lib/i18n.ts';
import { typeNameOf } from '../../../lib/usage.ts';
import { turnInto } from '../../actions.ts';
import { useAgentName } from '../../hooks.ts';
import { turnTypes, type TurnType } from '../../model.ts';
import { useBoot, useShell } from '../../store.ts';
import { PanelRow } from './PanelRows.tsx';

export function TurnPage() {
  const boot = useBoot();
  const agent = useAgentName();
  const [types, setTypes] = useState<TurnType[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let shown = true;
    api.types().then(
      (answer) => shown && setTypes(turnTypes(answer.types, boot.type)),
      (failure: unknown) => shown && setError(errorText(failure)),
    );
    return () => {
      shown = false;
    };
  }, [boot.type]);
  if (error) {
    return (
      <div role="alert" className="py-3 text-xs text-danger">
        {t('shareError', { error })}
      </div>
    );
  }
  if (!types?.length) return <div className="py-3 text-xs text-fg-muted">{t(types ? 'turnNone' : 'loading')}</div>;
  return (
    <div className="-mx-2 mt-2.5">
      {types.map((type) => (
        <PanelRow
          key={type.id}
          icon={<TypeIcon type={type.id} />}
          trailing={<ArrowRight className="size-[18px] shrink-0 text-fg-muted rtl:rotate-180" />}
          data-turn-into={type.id}
          onClick={() => {
            useShell.getState().closeShare();
            void turnInto(type, agent);
          }}
        >
          <span dir="auto" className="min-w-0 flex-1 truncate">
            {typeNameOf(type.title, type.id)}
          </span>
        </PanelRow>
      ))}
    </div>
  );
}
