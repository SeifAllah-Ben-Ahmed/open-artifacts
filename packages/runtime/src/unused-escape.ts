/**
 * The Escape a page made nothing of. A board that shows the page as a live card takes the keyboard back on it, so the
 * person who went into the page with the keyboard comes out the same way.
 */

const FIELD = 'input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=reset],[type=image]),textarea,select';
/** What the browser itself closes on Escape. */
const CLOSES = ['dialog:modal', '[popover]:not([popover=manual]):popover-open'];
const EVERY_CHANGE = { subtree: true, childList: true, attributes: true, characterData: true };

/** A plain press of Escape, not one of an input method and not one held down. */
export function isPlainEscape(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.repeat || event.isComposing || event.keyCode === 229) return false;
  return !(event.metaKey || event.ctrlKey || event.altKey || event.shiftKey);
}

function closesSomething(roots: ParentNode[]): boolean {
  if (document.fullscreenElement || document.pointerLockElement) return true;
  return CLOSES.some((selector) => {
    try {
      return roots.some((root) => root.querySelector(selector) !== null);
    } catch {
      return false;
    }
  });
}

function typesIn(target: EventTarget | undefined): boolean {
  if (document.designMode === 'on') return true;
  return target instanceof Element && (target.closest(FIELD) !== null || (target instanceof HTMLElement && target.isContentEditable));
}

function focusedElement(): Element | null {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at;
}

/** A change the press made in the page; marks of focus, and what the root and the body carry, are none. */
const countsAsUse = ({ attributeName, target }: MutationRecord): boolean =>
  attributeName === null || (!attributeName.includes('focus') && target !== document.documentElement && target !== document.body);

/**
 * Calls `unused` for each Escape that nothing in the page took: no listener prevented it, it closed nothing, it was not
 * pressed in a field, and after every listener ran the page is as it was, with focus where it was.
 */
export function watchUnusedEscape(unused: () => void): void {
  let pressed: KeyboardEvent | undefined;
  let changes: MutationObserver | undefined;
  let focus: Element | null = null;
  const settle = (event: KeyboardEvent): void => {
    queueMicrotask(() => {
      if (event !== pressed) return;
      const used = changes?.takeRecords().some(countsAsUse) === true;
      changes?.disconnect();
      pressed = undefined;
      if (!used && !event.defaultPrevented && focus === focusedElement()) unused();
    });
  };
  window.addEventListener(
    'keydown',
    (event) => {
      if (!isPlainEscape(event)) return;
      changes?.disconnect();
      pressed = undefined;
      const path = event.composedPath();
      const roots = [document, ...path.filter((at) => at instanceof ShadowRoot)];
      if (typesIn(path[0]) || closesSomething(roots)) return;
      pressed = event;
      focus = focusedElement();
      changes = new MutationObserver((records) => {
        if (!records.some(countsAsUse)) return;
        changes?.disconnect();
        pressed = undefined;
      });
      for (const root of roots) changes.observe(root, EVERY_CHANGE);
      // Moved behind the listeners the page added since the last press.
      window.removeEventListener('keydown', settle);
      window.addEventListener('keydown', settle);
    },
    true,
  );
}
