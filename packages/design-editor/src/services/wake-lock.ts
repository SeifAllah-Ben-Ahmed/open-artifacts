/** Keeps the display on while something plays full screen, where the browser can. */

/** A lock the browser let go of sooner than this is not asked for again until the page shows again. */
const KEPT_MS = 1_000;

/** Whether this document's Permissions Policy allows requesting a screen wake lock. */
function wakeLockAllowed(): boolean {
  if (typeof document === 'undefined') return true;
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?(feature: string): boolean };
    featurePolicy?: { allowsFeature?(feature: string): boolean };
  };
  const allowed = doc.permissionsPolicy?.allowsFeature?.('screen-wake-lock') ?? doc.featurePolicy?.allowsFeature?.('screen-wake-lock');
  return allowed !== false;
}

/** Returns the way to let the display sleep again. */
export function keepAwake(): () => void {
  const api = typeof navigator === 'undefined' ? undefined : (navigator as { wakeLock?: WakeLock }).wakeLock;
  if (!api || !wakeLockAllowed()) return () => {};
  let stopped = false;
  let asking = false;
  let lock: WakeLockSentinel | null = null;

  const ask = async (): Promise<void> => {
    if (stopped || asking || lock || document.visibilityState !== 'visible') return;
    asking = true;
    try {
      const got = await api.request('screen');
      if (stopped) {
        void got.release().catch(() => undefined);
        return;
      }
      const since = performance.now();
      lock = got;
      got.addEventListener('release', () => {
        lock = null;
        if (performance.now() - since > KEPT_MS) void ask();
      }, { once: true });
    } catch {
      // Not allowed here, or the battery is low: the display follows its own settings.
    } finally {
      asking = false;
    }
  };

  const shown = (): void => void ask();
  document.addEventListener('visibilitychange', shown);
  void ask();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', shown);
    void lock?.release().catch(() => undefined);
    lock = null;
  };
}
