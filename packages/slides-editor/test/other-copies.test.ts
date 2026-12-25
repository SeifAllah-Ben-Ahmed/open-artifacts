import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { onOtherCopies } from '../src/lib/other-copies.ts';

const event = (kind: string): Event => new Event(kind, { cancelable: true });

describe('the copy kept for the menus', () => {
  it('is forgotten when something else is copied or cut', () => {
    const page = new EventTarget();
    let forgotten = 0;
    const stop = onOtherCopies(page, () => forgotten++);
    page.dispatchEvent(event('copy'));
    page.dispatchEvent(event('cut'));
    page.dispatchEvent(event('paste'));
    assert.equal(forgotten, 2);
    stop();
    page.dispatchEvent(event('copy'));
    assert.equal(forgotten, 2);
  });
  it('is kept when another listener already handled the copy', () => {
    const page = new EventTarget();
    page.addEventListener('copy', (copy) => copy.preventDefault(), true);
    let kept = true;
    onOtherCopies(page, () => (kept = false));
    page.dispatchEvent(event('copy'));
    assert.equal(kept, true);
  });
});
