/**
 * The requests of the send providers (`send/providers/http.ts`): what is sent twice and what never is, answers that are
 * too long, too late or make no sense, and what of a service's own words may be shown.
 */

import './helpers.ts';
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { ask, originOf, said } from '../src/send/providers/http.ts';
import { startFakeWechat } from '../../../e2e/lib/fake-send-services.mjs';
import { failureOf } from './send-provider-rig.ts';

// Any of the fakes will do: only the connection matters here.
const fake = await startFakeWechat();
after(() => fake.close());
const label = 'Service';
const signal = new AbortController().signal;
const at = (path: string): string => `${fake.origin}/cgi-bin/${path}`;

test('a request that makes something goes out once, and is uncertain only when it went out', async () => {
  fake.drop('make');
  assert.equal((await failureOf(ask(at('make'), { label, signal, json: {}, creates: true }))).code, 'uncertain');
  assert.equal(fake.asked('make').length, 1);
  fake.drop('read');
  await ask(at('read'), { label, signal });
  assert.equal(fake.asked('read').length, 2);
  fake.drop('gone', { times: 5 });
  assert.equal((await failureOf(ask(at('gone'), { label, signal }))).code, 'upstream_error');
  assert.equal(fake.asked('gone').length, 2);

  const closed = await startFakeWechat();
  await closed.close();
  const never = await failureOf(ask(`${closed.origin}/make?access_token=abc`, { label, signal, json: {}, creates: true }));
  assert.equal(never.code, 'upstream_error');
  assert.ok(!JSON.stringify([never.toError(), never.log]).includes('abc'));
});

test('an answer that is too long or too late', async () => {
  for (const creates of [false, true]) {
    fake.fail('long', { text: 'x'.repeat(5000) });
    assert.equal((await failureOf(ask(at('long'), { label, signal, json: {}, maxBytes: 1000, creates }))).code, creates ? 'uncertain' : 'upstream_error');
    const held = fake.hold('late');
    assert.equal((await failureOf(ask(at('late'), { label, signal, json: {}, timeoutMs: 50, creates }))).code, creates ? 'uncertain' : 'timeout');
    held.release();
  }
});

test('a service’s words are shown in one line, without a secret or the query of an address', () => {
  assert.equal(said('no\n token  abc/d+e or abc%2Fd%2Be', ['abc/d+e']), 'no token … or …');
  assert.equal(said('see https://example.com/a?project=1&key=2 and access_token=xyz&b=1.'), 'see https://example.com/a and access_token=…&b=1.');
  assert.equal(said('x'.repeat(1000))!.length, 300);
  assert.equal(said(undefined), undefined);
  assert.equal(said(' \n'), undefined);
});

test('only an address of this computer stands in for a service', () => {
  const variable = 'OPEN_ARTIFACTS_SEND_TEST_URL';
  const real = 'https://api.example.com';
  for (const [value, origin] of [['http://127.0.0.1:81/x', 'http://127.0.0.1:81'], ['http://localhost:81', 'http://localhost:81'], ['https://example.com', real], ['http://10.0.0.1', real], ['file:///tmp', real], ['', real]] as const) {
    process.env[variable] = value;
    assert.equal(originOf(real, variable), origin, value);
  }
  delete process.env[variable];
  assert.equal(originOf(real, variable), real);
});
