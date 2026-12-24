import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_IDLE, cardEditsOriginal, cardLeft, cardLook, type CardFocus, type CardUse } from '../src/card-in-use.ts';

const inFrame: CardFocus = { frame: true, window: true, bar: false };
const away: CardFocus = { frame: false, window: true, bar: false };
const look = (use: CardUse, ...focus: CardFocus[]): CardUse => focus.reduce(cardLook, use);

test('a card is in use after two looks with focus in its frame', () => {
  assert.equal(look(CARD_IDLE, inFrame).using, false);
  assert.equal(look(CARD_IDLE, inFrame, inFrame).using, true);
  assert.equal(look(CARD_IDLE, inFrame, away, inFrame).using, false);
});

test('focus going elsewhere in the window ends it; another window or the bar does not', () => {
  const using = look(CARD_IDLE, inFrame, inFrame);
  assert.equal(look(using, away).using, false);
  assert.equal(look(using, { ...away, window: false }).using, true);
  assert.equal(look(using, { ...away, bar: true }).using, true);
});

test('after Done the card is entered again only once focus has left its frame', () => {
  const left = cardLeft(look(CARD_IDLE, inFrame, inFrame));
  assert.equal(left.using, false);
  assert.equal(look(left, inFrame, inFrame, inFrame).using, false);
  assert.equal(look(left, away, inFrame, inFrame).using, true);
});

test('which cards change the original', () => {
  for (const type of ['docs', 'sheets', 'slides', 'design', 'page', 'data']) assert.equal(cardEditsOriginal(type, ''), true, type);
  assert.equal(cardEditsOriginal('motion', ''), false);
  assert.equal(cardEditsOriginal('data', '#page-one'), false);
  assert.equal(cardEditsOriginal('design', '#page-one'), true);
  assert.equal(cardEditsOriginal('slides', '#slide-0123456789ab'), true);
  assert.equal(cardEditsOriginal('slides', '#slide-~0123456789ab'), true);
  assert.equal(cardEditsOriginal('slides', '#slide-3'), false);
  assert.equal(cardEditsOriginal('design', '#artboard-main'), false);
});
