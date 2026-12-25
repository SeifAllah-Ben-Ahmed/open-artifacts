import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { keepAwake } from '../src/services/wake-lock.ts';

const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const origDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

function stubEnv(options: { allowsFeature?: (feature: string) => boolean; usePermissionsPolicy?: boolean }) {
  const calls: string[] = [];
  let released = 0;
  const listeners = new Map<string, Set<() => void>>();

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      wakeLock: {
        request: async (type: string) => {
          calls.push(type);
          return {
            release: async () => {
              released += 1;
            },
            addEventListener: () => {},
          };
        },
      },
    },
  });

  const doc: Record<string, unknown> = {
    visibilityState: 'visible',
    addEventListener: (event: string, fn: () => void) => {
      let set = listeners.get(event);
      if (!set) listeners.set(event, (set = new Set()));
      set.add(fn);
    },
    removeEventListener: (event: string, fn: () => void) => {
      listeners.get(event)?.delete(fn);
    },
  };
  if (options.allowsFeature) {
    if (options.usePermissionsPolicy) doc.permissionsPolicy = { allowsFeature: options.allowsFeature };
    else doc.featurePolicy = { allowsFeature: options.allowsFeature };
  }
  Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });

  return { calls, getReleased: () => released };
}

afterEach(() => {
  if (origNavigator) Object.defineProperty(globalThis, 'navigator', origNavigator);
  else delete (globalThis as Record<string, unknown>).navigator;
  if (origDocument) Object.defineProperty(globalThis, 'document', origDocument);
  else delete (globalThis as Record<string, unknown>).document;
});

describe('keepAwake', () => {
  it('requests and releases a screen wake lock when allowed', async () => {
    const env = stubEnv({ allowsFeature: (feature) => feature === 'screen-wake-lock' });
    const stop = keepAwake();
    await Promise.resolve();
    assert.deepEqual(env.calls, ['screen']);
    stop();
    await Promise.resolve();
    assert.equal(env.getReleased(), 1);
  });

  it('skips requesting when featurePolicy blocks screen-wake-lock', async () => {
    const env = stubEnv({ allowsFeature: () => false });
    const stop = keepAwake();
    await Promise.resolve();
    assert.deepEqual(env.calls, []);
    stop();
  });

  it('skips requesting when permissionsPolicy blocks screen-wake-lock', async () => {
    const env = stubEnv({ allowsFeature: () => false, usePermissionsPolicy: true });
    const stop = keepAwake();
    await Promise.resolve();
    assert.deepEqual(env.calls, []);
    stop();
  });
});
