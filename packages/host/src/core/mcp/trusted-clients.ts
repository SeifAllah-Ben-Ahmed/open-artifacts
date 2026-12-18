/**
 * seifhub patch (see PATCHES.md at the repository root): trusted pre-registered clients.
 *
 * An `OA_OAUTH_CLIENTS` entry with `"trusted": true` is an app the site's operator runs (a first-party client), so
 * `GET /oauth/authorize` issues its code without the consent page. Everything else is the same as Allow: the request
 * is checked first (client, redirect URI, PKCE, resource), the person must be signed in, the `mcp.connect` guard can
 * still refuse, and the approval goes to the audit log (`mcp.consent_approved`, with `trusted: true`).
 */

import { guards, guardSentence } from '../plugins/hooks.ts';
import type { BaseCtx } from '../http.ts';
import type { UserPrincipal } from '../types.ts';
import type { McpConfig } from './config.ts';
import { MCP_CODE_TTL_MS, type McpScope } from './metadata.ts';
import type { McpClientRecord } from './store.ts';

/** Whether a client is one the configuration lists as trusted (only a configured client can be). */
export function isTrustedClient(config: McpConfig, client: McpClientRecord): boolean {
  return client.kind === 'config' && config.clients.some((c) => c.clientId === client.id && c.trusted === true);
}

/** The approval of a checked authorization request: where to send the person, or the guard's refusal. */
export async function approveTrustedClient(
  ctx: BaseCtx,
  person: UserPrincipal,
  request: { client: McpClientRecord; redirectUri: string; state: string | null; codeChallenge: string; scopes: McpScope[]; resource: string },
  issuer: string,
): Promise<{ location: string } | { refusal: string }> {
  const { client, redirectUri, state } = request;
  const refusal = ctx.plugins ? await guardSentence(() => guards.mcpConnect(ctx, person, { client: { id: client.id, name: client.name } })) : null;
  if (refusal !== null) return { refusal };
  const { code } = await ctx.catalog.createOAuthCode({
    clientId: client.id,
    userId: person.id,
    redirectUri,
    codeChallenge: request.codeChallenge,
    scopes: request.scopes,
    resource: request.resource,
    ttlMs: MCP_CODE_TTL_MS,
  });
  await ctx.catalog.appendAudit({ actorKind: 'user', actorId: person.id, action: 'mcp.consent_approved', detail: { client: client.id, scopes: request.scopes, trusted: true } });
  const url = new URL(redirectUri);
  url.searchParams.set('code', code);
  if (state !== null) url.searchParams.set('state', state);
  url.searchParams.set('iss', issuer);
  return { location: url.href };
}
