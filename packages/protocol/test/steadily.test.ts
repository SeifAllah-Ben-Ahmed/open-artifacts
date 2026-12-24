/** Reading files that another program may hold for a moment (`steadily.ts`). */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isRefusal, steadily } from '../src/steadily.ts';

const failure = (code: string): Error => Object.assign(new Error(code), { code });

describe('steadily', () => {
  it('looks again when a file refused, and answers what it then finds', async () => {
    for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
      let looks = 0;
      assert.equal(await steadily(() => { if (++looks < 3) throw failure(code); return 'there'; }), 'there');
      assert.equal(looks, 3);
    }
  });

  it('throws the refusal when it does not pass', async () => {
    let looks = 0;
    await assert.rejects(steadily(async () => { looks++; throw failure('EPERM'); }), { code: 'EPERM' });
    assert.equal(looks, 4);
  });

  it('takes any other failure at its word', async () => {
    let looks = 0;
    await assert.rejects(steadily(() => { looks++; throw failure('ENOENT'); }), { code: 'ENOENT' });
    assert.equal(looks, 1);
    assert.deepEqual([failure('ENOENT'), new Error('x'), null, 'EPERM'].map(isRefusal), [false, false, false, false]);
  });
});
