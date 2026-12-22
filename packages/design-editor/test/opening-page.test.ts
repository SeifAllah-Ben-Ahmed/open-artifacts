import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openingPage } from '../src/lib/opening-page.ts';

const pages = [{ id: 'first', name: 'First' }, { id: 'review', name: 'Review' }, { id: 'print', name: 'Print' }];

describe('the page a canvas opens on', () => {
  it('is the linked page, else the one last viewed here, else the launch page, else the first', () => {
    const canvas = { pages, launch: { view: 'canvas' as const, page: 'review' } };
    assert.equal(openingPage(canvas, 'first', 'print'), 'first');
    assert.equal(openingPage(canvas, null, 'print'), 'print');
    assert.equal(openingPage(canvas, null, null), 'review');
    assert.equal(openingPage({ pages }, null, null), 'first');
  });

  it('passes over a remembered page that is gone', () => {
    assert.equal(openingPage({ pages, launch: { view: 'canvas', page: 'review' } }, null, 'deleted'), 'review');
    assert.equal(openingPage({ pages: [] }, null, 'deleted'), null);
  });

  it('leaves a canvas set to open on one artboard alone', () => {
    assert.equal(openingPage({ pages, launch: { view: 'focused', file: 'Main.dc.html' } }, null, 'print'), 'first');
  });
});
