import { useCallback, type RefObject } from 'react';
import { watchPopupBack } from './android-back.ts';

type OwnRef<T> = RefObject<T | null> | ((popup: T | null) => void);

function hold<T>(own: OwnRef<T>, popup: T | null): void {
  if (typeof own === 'function') own(popup);
  else own.current = popup;
}

/** {@link watchPopupBack} for a popup with a ref of its own; a function given as `own` must keep its identity. */
export function usePopupBackRef<T extends HTMLElement>(own: OwnRef<T>): (popup: T | null) => (() => void) | undefined {
  return useCallback(
    (popup: T | null) => {
      hold(own, popup);
      if (!popup) return undefined;
      const release = watchPopupBack(popup);
      return () => {
        release?.();
        hold(own, null);
      };
    },
    [own],
  );
}
