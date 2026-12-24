import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPartReport, watchCardPart, watchOperating, PART_MISSING_MS } from '../src/part-report.ts';

/** A canvas of named artboards. */
function designPlace(hash: string, boards: readonly string[] | null): boolean | null {
  const name = /^#artboard-(.+)$/.exec(hash)?.[1];
  return name === undefined || boards === null ? null : boards.includes(name);
}

function setup(asked: string, boards: string[] | null) {
  let now = 0;
  const timers = new Set<{ at: number; run: () => void }>();
  const sent: boolean[] = [];
  const arrived: string[] = [];
  const state = { boards, busy: false };
  const report = createPartReport({
    asked,
    present: (hash) => designPlace(hash, state.boards),
    busy: () => state.busy,
    send: (found) => sent.push(found),
    arrive: (hash) => arrived.push(hash),
    later: (run, ms) => {
      const timer = { at: now + ms, run };
      timers.add(timer);
      return () => timers.delete(timer);
    },
  });
  const pass = (ms: number): void => {
    const until = now + ms;
    for (;;) {
      const next = [...timers].filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers.delete(next);
      now = next.at;
      next.run();
    }
    now = until;
  };
  report.check();
  return { report, state, sent, arrived, pass };
}

test('a place that is there is never reported', () => {
  const at = setup('#artboard-main', ['main']);
  at.pass(5000);
  assert.deepEqual(at.sent, []);
});

test('a missing place is reported once, after it stayed missing', () => {
  const at = setup('#artboard-gone', ['main']);
  at.pass(PART_MISSING_MS - 1);
  assert.deepEqual(at.sent, []);
  at.pass(1);
  at.report.check();
  at.pass(5000);
  assert.deepEqual(at.sent, [false]);
});

test('a place that arrives within the wait is not reported', () => {
  const at = setup('#artboard-late', ['main']);
  at.pass(500);
  at.state.boards = ['main', 'late'];
  at.report.check();
  at.pass(5000);
  assert.deepEqual(at.sent, []);
});

test('a place that arrives after the report is reported found, once, and gone to', () => {
  const at = setup('#artboard-late', ['main']);
  at.pass(1000);
  at.state.boards = ['main', 'late'];
  at.report.check();
  at.report.check();
  assert.deepEqual(at.sent, [false, true]);
  assert.deepEqual(at.arrived, ['#artboard-late']);
});

test('a place deleted later goes the same way', () => {
  const at = setup('#artboard-main', ['main']);
  at.state.boards = [];
  at.report.check();
  at.pass(1000);
  assert.deepEqual(at.sent, [false]);
});

test('no place, an unknown one and a page still loading report nothing', () => {
  for (const [asked, boards] of [['', ['main']], ['#something', ['main']], ['#artboard-gone', null]] as const) {
    const at = setup(asked, boards ? [...boards] : null);
    at.pass(5000);
    assert.deepEqual(at.sent, [], asked);
  }
});

test('the report waits for someone at work to stop', () => {
  const at = setup('#artboard-gone', ['main']);
  at.state.busy = true;
  at.pass(3000);
  assert.deepEqual(at.sent, []);
  at.state.busy = false;
  at.pass(250);
  assert.deepEqual(at.sent, [false]);
});

test('asking for another place takes the report back', () => {
  for (const next of ['', '#artboard-main', '#something']) {
    const at = setup('#artboard-gone', ['main']);
    at.pass(1000);
    at.report.ask(next);
    assert.deepEqual(at.sent, [false, true], next);
  }
});

test('typing and a held pointer count as at work', () => {
  const target = new EventTarget();
  let now = 0;
  const watch = watchOperating(target, () => now);
  assert.equal(watch.busy(), false);
  target.dispatchEvent(new Event('pointerdown'));
  assert.equal(watch.busy(), true);
  target.dispatchEvent(new Event('pointerup'));
  target.dispatchEvent(new Event('keydown'));
  assert.equal(watch.busy(), true);
  now = 1000;
  assert.equal(watch.busy(), false);
  watch.stop();
});

test('a card hears only its own frame, from the address it shows, and counts a new document as found', () => {
  const window = new EventTarget();
  Object.assign(globalThis, { window });
  const frame = Object.assign(new EventTarget(), { contentWindow: {} });
  const heard: boolean[] = [];
  const stop = watchCardPart(frame as unknown as HTMLIFrameElement, 'http://cards.test/a/x#artboard-gone', (found) => heard.push(found));
  const say = (data: unknown, source: unknown = frame.contentWindow, origin = 'http://cards.test'): void => {
    window.dispatchEvent(Object.assign(new Event('message'), { data, source, origin }));
  };
  say({ openArtifacts: 'embed_part', found: false }, {});
  say({ openArtifacts: 'embed_part', found: false }, frame.contentWindow, 'http://other.test');
  say({ openArtifacts: 'embed_part', found: 'no' });
  say(null);
  say({ openArtifacts: 'embed_part', found: false });
  frame.dispatchEvent(new Event('load'));
  stop();
  say({ openArtifacts: 'embed_part', found: false });
  assert.deepEqual(heard, [false, true]);
  Reflect.deleteProperty(globalThis, 'window');
});
