import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { isPlainEscape, watchUnusedEscape } from '../src/unused-escape.ts';

type Listener = (event: KeyboardEvent) => void;
type Change = { attributeName: string | null; target: unknown };

class Node {
  readonly fields: string[];
  shadowRoot: null = null;
  isContentEditable = false;
  constructor(...fields: string[]) {
    this.fields = fields;
  }
  closest(): Node | null {
    return this.fields.length > 0 ? this : null;
  }
}
class Root {}

/** A page with one focused element, whose listeners run in the order a browser runs them. */
class Page {
  readonly capture: Listener[] = [];
  bubble: Listener[] = [];
  changes: Change[] = [];
  open: string[] = [];
  unused = 0;
  readonly button = new Node();
  readonly document = {
    activeElement: this.button as Node | null,
    fullscreenElement: null as unknown,
    pointerLockElement: null,
    designMode: 'off',
    documentElement: new Node(),
    body: new Node(),
    querySelector: (selector: string) => (this.open.includes(selector) ? {} : null),
  };

  async press(over: Partial<KeyboardEvent> = {}, target: Node = this.button): Promise<void> {
    const event = { key: 'Escape', keyCode: 27, repeat: false, isComposing: false, defaultPrevented: false, composedPath: () => [target], ...over } as KeyboardEvent;
    for (const listener of this.capture) listener(event);
    for (const listener of [...this.bubble]) listener(event);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

describe('an Escape the page made nothing of', () => {
  let page: Page;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  const put = (name: string, value: unknown): void => {
    saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  };

  beforeEach(() => {
    page = new Page();
    put('document', page.document);
    put('Element', Node);
    put('HTMLElement', Node);
    put('ShadowRoot', Root);
    put(
      'MutationObserver',
      class {
        observe(): void {}
        disconnect(): void {}
        takeRecords(): Change[] {
          return page.changes.splice(0);
        }
      },
    );
    put('window', {
      addEventListener: (_type: string, listener: Listener, capture?: boolean) => (capture ? page.capture : page.bubble).push(listener),
      removeEventListener: (_type: string, listener: Listener) => (page.bubble = page.bubble.filter((one) => one !== listener)),
    });
    watchUnusedEscape(() => (page.unused += 1));
  });
  afterEach(() => {
    for (const [name, was] of saved) {
      if (was) Object.defineProperty(globalThis, name, was);
      else Reflect.deleteProperty(globalThis, name);
    }
    saved.clear();
  });

  it('is told, each time it is pressed', async () => {
    await page.press();
    await page.press();
    assert.equal(page.unused, 2);
  });

  it('is not one of another key, one with a modifier, one held down or one of an input method', async () => {
    const others: Partial<KeyboardEvent>[] = [{ key: 'Enter' }, { shiftKey: true }, { metaKey: true }, { ctrlKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }, { keyCode: 229 }];
    for (const over of others) {
      assert.equal(isPlainEscape({ key: 'Escape', keyCode: 27, ...over } as KeyboardEvent), false, JSON.stringify(over));
      await page.press(over);
    }
    assert.equal(page.unused, 0);
  });

  it('is the page’s while a field, a dialog, a popover or full screen has it', async () => {
    await page.press({}, new Node('input'));
    const editable = new Node();
    editable.isContentEditable = true;
    await page.press({}, editable);
    for (const selector of ['dialog:modal', '[popover]:not([popover=manual]):popover-open']) {
      page.open = [selector];
      await page.press();
    }
    page.open = [];
    page.document.fullscreenElement = page.button;
    await page.press();
    assert.equal(page.unused, 0);
    page.document.fullscreenElement = null;
    await page.press();
    assert.equal(page.unused, 1);
  });

  it('is the page’s when a listener prevents it, moves the focus or changes the page, also one added after the last press', async () => {
    let act: Listener = () => {};
    await page.press();
    page.bubble.push((event) => act(event));
    act = (event) => Object.assign(event, { defaultPrevented: true });
    await page.press();
    act = () => (page.document.activeElement = page.document.body);
    await page.press();
    act = () => page.changes.push({ attributeName: null, target: page.button });
    await page.press();
    act = () => page.changes.push({ attributeName: 'aria-expanded', target: page.button });
    await page.press();
    assert.equal(page.unused, 1);
    act = () => page.changes.push({ attributeName: 'data-focus-visible', target: page.button }, { attributeName: 'class', target: page.document.body });
    await page.press();
    assert.equal(page.unused, 2);
  });
});
