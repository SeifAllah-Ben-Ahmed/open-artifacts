/**
 * What the Share panel's pages are made of: the title row (with Back on a page behind another), a group's heading, a row
 * with a framed icon, and a row of the panel's foot, which opens a page.
 */

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { IconButton, cn } from '@openartifactsai/ui';
import { t } from '../../../lib/i18n.ts';
import { useShell } from '../../store.ts';

/** A page's title row. `children`: its own controls, before Close. */
export function PanelHeader({ title, onBack, back, children }: { title: string; onBack?: (() => void) | undefined; back?: Record<`data-${string}`, string> | undefined; children?: ReactNode }) {
  return (
    <div className="mb-1.5 flex items-center gap-1">
      {onBack ? <IconButton label={t('detailsBack')} icon={<ChevronLeft className="size-[18px] rtl:rotate-180" />} size="lg" noTooltip className="-ms-2 me-1" data-share-back="" {...back} onClick={onBack} /> : null}
      <h2 dir="auto" title={title} className="m-0 me-1 min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.01em]">
        {title}
      </h2>
      {children}
      <IconButton label={t('close')} icon={<X className="size-[18px]" />} size="lg" noTooltip className="-me-1.5" onClick={() => useShell.getState().closeShare()} />
    </div>
  );
}

/** A group's heading and its rows. */
export function RowGroup({ id, label, children, ...data }: { id: string; label: string; children: ReactNode } & Record<`data-${string}`, string>) {
  return (
    <section aria-labelledby={id} className="mt-3 first:mt-1" {...data}>
      <h3 id={id} className="m-0 text-[13px] font-normal text-fg-muted">
        {label}
      </h3>
      <div className="-mx-2 mt-1">{children}</div>
    </section>
  );
}

const ROW_FRAME = 'flex w-full items-center gap-3 rounded-[10px] px-2 text-start';
const ROW_PRESS = 'outline-none hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-45 disabled:hover:bg-transparent';

/** A row's framed icon. */
export function RowTile({ children, dashed }: { children: ReactNode; dashed?: boolean }) {
  return <span className={cn('grid size-9 shrink-0 place-items-center rounded-[10px] border border-line', dashed && 'border-dashed')}>{children}</span>;
}

/** A row that does one thing when pressed. `children`: its words; `trailing`: what the press leads to. */
export function PanelRow({ icon, dashed, trailing, className, children, ...button }: { icon: ReactNode; dashed?: boolean; trailing?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement> & Partial<Record<`data-${string}`, string>>) {
  return (
    <button type="button" className={cn(ROW_FRAME, ROW_PRESS, 'min-h-12 py-1.5', className)} {...button}>
      <RowTile dashed={!!dashed}>{icon}</RowTile>
      {children}
      {trailing}
    </button>
  );
}

/** A row with a button of its own at its end. */
export function PanelLine({ icon, action, children }: { icon: ReactNode; action: ReactNode; children: ReactNode }) {
  return (
    <div className={cn(ROW_FRAME, 'min-h-12 py-1.5')}>
      <RowTile>{icon}</RowTile>
      <span dir="auto" className="min-w-0 flex-1 truncate">
        {children}
      </span>
      {action}
    </div>
  );
}

/** A row that opens a page of the panel; `step` names the page. */
export function StepRow({ step, icon, label, disabled, onOpen }: { step: string; icon: ReactNode; label: string; disabled?: boolean; onOpen: () => void }) {
  return (
    <button type="button" data-share-step={step} disabled={disabled} className={cn(ROW_FRAME, ROW_PRESS, 'min-h-10 py-1 hover:bg-hover')} onClick={onOpen}>
      <span className="grid size-6 shrink-0 place-items-center text-fg-muted">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <ChevronRight className="size-4 shrink-0 text-fg-muted rtl:rotate-180" />
    </button>
  );
}
