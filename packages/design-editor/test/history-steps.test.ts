import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTakeStep, useDocument } from '../src/state/document.ts';

const doc = useDocument.getState;
const note = (x: number) => ({ x, y: 0, text: 'n' });
const open = () => doc().load({ title: 'History', readOnly: false, canvas: { text: JSON.stringify({ notes: { a: note(0), b: note(0) } }), hash: '1' }, boards: {} });
const move = (id: 'a' | 'b', x: number) => doc().updateCanvas((c) => ({ ...c, notes: { ...c.notes, [id]: { ...c.notes[id]!, x } } }));
/** The canvas as it stands after someone else's change. */
const elsewhere = (notes: Record<string, ReturnType<typeof note>>) => useDocument.setState({ canvas: { ...doc().canvas, notes } });

test('there is no step to take before anything is done', () => {
  open();
  assert.equal(canTakeStep(doc(), 'undo'), false);
  assert.equal(canTakeStep(doc(), 'redo'), false);
  move('a', 5);
  assert.equal(canTakeStep(doc(), 'undo'), true);
  doc().undoLast();
  assert.equal(canTakeStep(doc(), 'undo'), false);
  assert.equal(canTakeStep(doc(), 'redo'), true);
});

test('a step someone else has already taken back no longer counts', () => {
  open();
  move('a', 5);
  elsewhere({ a: note(0), b: note(0) });
  assert.equal(doc().undo.length, 1);
  assert.equal(canTakeStep(doc(), 'undo'), false);
});

test('one step that still does something is enough, wherever it is on the list', () => {
  open();
  move('b', 3);
  move('a', 5);
  elsewhere({ b: note(3) });
  assert.equal(canTakeStep(doc(), 'undo'), true);
});
