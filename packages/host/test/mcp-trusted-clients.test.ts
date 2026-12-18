/**
 * seifhub patch (PATCHES.md): an `OA_OAUTH_CLIENTS` entry marked `trusted` is authorized without the consent page,
 * after the same checks as any other request; every other client still sees the page.
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ConfigError } from '../src/core/config.ts';
import { parseMcpConfig } from '../src/core/mcp/config.ts';
import { isTrustedClient } from '../src/core/mcp/trusted-clients.ts';
import { APP, CONFIG_CLIENT, CONFIG_REDIRECT, makeMcpHost, pkce, type McpHost } from './mcp-fixture.ts';

const TRUSTED = 'lumen-chat';
const TRUSTED_REDIRECT = 'https://api.example.com/api/chat/open-artifacts/callback';

describe('trusted OAuth clients (seifhub patch)', () => {
  let host: McpHost;
  let cookie: string;

  before(async () => {
    host = await makeMcpHost({
      env: {
        OA_OAUTH_CLIENTS: JSON.stringify([
          { client_id: CONFIG_CLIENT, client_name: 'Desk App', redirect_uris: [CONFIG_REDIRECT] },
          { client_id: TRUSTED, client_name: 'Lumen Chat', redirect_uris: [TRUSTED_REDIRECT], trusted: true },
        ]),
      },
    });
    ({ cookie } = await host.person('Ada'));
  });
  after(() => host.close());

  const params = (clientId: string, redirectUri: string, challenge: string): URLSearchParams =>
    new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st-trusted',
      resource: `${APP}/mcp`,
    });

  it('reads the flag, and refuses one that is not true or false', () => {
    const config = { appOrigin: APP };
    const parsed = parseMcpConfig(
      {
        OA_OAUTH_CLIENTS: JSON.stringify([
          { client_id: 'a', redirect_uris: [TRUSTED_REDIRECT], trusted: true },
          { client_id: 'b', redirect_uris: [TRUSTED_REDIRECT], trusted: false },
          { client_id: 'c', redirect_uris: [TRUSTED_REDIRECT] },
        ]),
      },
      config,
    );
    assert.deepEqual(
      parsed.clients.map((c) => [c.clientId, c.trusted === true]),
      [
        ['a', true],
        ['b', false],
        ['c', false],
      ],
    );
    assert.throws(() => parseMcpConfig({ OA_OAUTH_CLIENTS: JSON.stringify([{ client_id: 'd', redirect_uris: [TRUSTED_REDIRECT], trusted: 'yes' }]) }, config), ConfigError);
  });

  it('trusts only a configured client, never a registered or metadata-document one with the same id', () => {
    const config = parseMcpConfig({ OA_OAUTH_CLIENTS: JSON.stringify([{ client_id: TRUSTED, redirect_uris: [TRUSTED_REDIRECT], trusted: true }]) }, { appOrigin: APP });
    const client = { id: TRUSTED, name: 'Lumen Chat', redirectUris: [TRUSTED_REDIRECT], metadataUrl: null, clientUri: null, createdAt: '2026-06-01T00:00:00.000Z', fetchedAt: null };
    assert.equal(isTrustedClient(config, { ...client, kind: 'config' }), true);
    assert.equal(isTrustedClient(config, { ...client, kind: 'dcr' }), false);
    assert.equal(isTrustedClient(config, { ...client, kind: 'cimd' }), false);
  });

  it('gives a trusted client its code without the consent page, and the code works', async () => {
    const { verifier, challenge } = pkce();
    const response = await host.fetch(`/oauth/authorize?${params(TRUSTED, TRUSTED_REDIRECT, challenge)}`, { cookie });
    assert.ok(response.status === 302 || response.status === 303, await response.clone().text());
    const back = new URL(response.headers.get('location') ?? '');
    assert.equal(`${back.origin}${back.pathname}`, TRUSTED_REDIRECT);
    assert.equal(back.searchParams.get('state'), 'st-trusted');
    assert.equal(back.searchParams.get('iss'), APP);
    const code = back.searchParams.get('code');
    assert.ok(code);

    const token = await host.fetch('/oauth/token', {
      form: { grant_type: 'authorization_code', code, client_id: TRUSTED, redirect_uri: TRUSTED_REDIRECT, code_verifier: verifier, resource: `${APP}/mcp` },
    });
    assert.equal(token.status, 200, await token.clone().text());
    const { access_token: accessToken } = (await token.json()) as { access_token: string };
    assert.equal((await host.rpc(accessToken, 'ping')).status, 200);

    const audit = await host.catalog.driver.all<{ detail_json: string }>("SELECT detail_json FROM audit WHERE action = 'mcp.consent_approved'");
    assert.ok(audit.some((row) => JSON.parse(row.detail_json).client === TRUSTED && JSON.parse(row.detail_json).trusted === true));
  });

  it('still shows the consent page to a configured client that is not trusted', async () => {
    const page = await host.fetch(`/oauth/authorize?${params(CONFIG_CLIENT, CONFIG_REDIRECT, pkce().challenge)}`, { cookie });
    assert.equal(page.status, 200);
    assert.match(await page.text(), /name="decision" value="approve"/);
  });

  it('sends a signed-out person to sign in first, and gives no code', async () => {
    const response = await host.fetch(`/oauth/authorize?${params(TRUSTED, TRUSTED_REDIRECT, pkce().challenge)}`);
    assert.ok(response.status === 302 || response.status === 303);
    const location = response.headers.get('location') ?? '';
    assert.match(location, /return_to=/);
    assert.doesNotMatch(location, /[?&]code=/);
  });

  it('checks the request first: an unregistered redirect URI or a missing PKCE challenge gets no code', async () => {
    const elsewhere = await host.fetch(`/oauth/authorize?${params(TRUSTED, 'https://attacker.example/callback', pkce().challenge)}`, { cookie });
    assert.equal(elsewhere.status, 400);
    assert.equal(elsewhere.headers.get('location'), null);

    const noPkce = params(TRUSTED, TRUSTED_REDIRECT, pkce().challenge);
    noPkce.delete('code_challenge');
    const refused = await host.fetch(`/oauth/authorize?${noPkce}`, { cookie });
    const back = new URL(refused.headers.get('location') ?? '');
    assert.equal(back.searchParams.get('error'), 'invalid_request');
    assert.equal(back.searchParams.get('code'), null);
  });
});
