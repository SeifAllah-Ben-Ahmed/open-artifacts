/**
 * Idle waits: how a session whose app can start a turn from a background hook hears that messages wait for it.
 *
 * Claude Code runs a plugin's monitor only in its terminal. In its desktop app nothing told an idle session of a comment:
 * it stayed in the inbox until the person wrote in the session. There the plugin's `Stop` hook leaves
 * `open-artifacts watch --rewake` running in the background, which holds one wait here (`session.idle`) and ends with exit
 * code 2 once messages wait; Claude Code then starts a turn, whose `UserPromptSubmit` hook hands them over.
 *
 * A wait takes nothing from the inbox: when the turn does not start, the messages are still there for the next one. A
 * session has one wait at a time: each `Stop` starts a new one, and the one before it ends (`replaced`).
 */

/** How long after the last message came a wait answers, ms: several comments sent at once start one turn. */
export const IDLE_SETTLE_MS = 1500;

/** How an idle wait ended: messages wait, a newer wait of the session took its place, or its time was up. */
export type IdleWaitEnd = 'messages' | 'replaced' | 'timeout';

interface OpenWait {
  end: (how: IdleWaitEnd) => void;
  /** Looks at the inbox once it has been quiet for the settle time. */
  settle: () => void;
}

/** The open idle waits, one per session key. */
export class IdleWaits {
  private readonly open = new Map<string, OpenWait>();
  private readonly waits: (key: string) => boolean;
  private readonly settleMs: number;

  /** `waits`: whether messages wait in the inbox of a session key now. */
  constructor(options: { waits: (key: string) => boolean; settleMs?: number }) {
    this.waits = options.waits;
    this.settleMs = options.settleMs ?? IDLE_SETTLE_MS;
  }

  /** Resolves once messages have waited for `key` for the settle time, those already there included. */
  wait(key: string, timeoutMs: number, signal?: AbortSignal): Promise<IdleWaitEnd> {
    this.open.get(key)?.end('replaced');
    return new Promise((resolve) => {
      let settling: ReturnType<typeof setTimeout> | undefined;
      const wait: OpenWait = {
        end: (how) => {
          clearTimeout(settling);
          clearTimeout(timer);
          signal?.removeEventListener('abort', aborted);
          if (this.open.get(key) === wait) this.open.delete(key);
          resolve(how);
        },
        settle: () => {
          clearTimeout(settling);
          // The hook that runs at the end of the same turn, or a call of the agent's, may have taken them meanwhile.
          settling = setTimeout(() => {
            if (this.waits(key)) wait.end('messages');
          }, this.settleMs);
          settling.unref?.();
        },
      };
      const aborted = (): void => wait.end('timeout');
      const timer = setTimeout(() => wait.end('timeout'), timeoutMs);
      timer.unref?.();
      signal?.addEventListener('abort', aborted, { once: true });
      this.open.set(key, wait);
      if (signal?.aborted) wait.end('timeout');
      else if (this.waits(key)) wait.settle();
    });
  }

  /** Messages came to wait for `key`. */
  queued(key: string): void {
    this.open.get(key)?.settle();
  }

  /** Whether a message that comes for `key` now starts a turn in its session. */
  has(key: string | null | undefined): boolean {
    return !!key && this.open.has(key);
  }

  /** Ends every wait (the daemon closes). */
  close(): void {
    for (const wait of [...this.open.values()]) wait.end('timeout');
  }
}
