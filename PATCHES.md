# SeifHub patches on Open Artifacts

This fork (`seifhub` branch) is upstream `main` plus the patches below. `main` mirrors
[openartifactsai/open-artifacts](https://github.com/openartifactsai/open-artifacts) exactly; never commit to it.
Licensed Apache-2.0 like upstream (`LICENSE`, `NOTICE`); files changed here are marked "seifhub patch".

| Patch | What and why | Files | Upstream |
| --- | --- | --- | --- |
| Upstream sync | A daily workflow sets `main` to upstream and rebases `seifhub` onto it, checked like upstream CI. Needs the `SYNC_TOKEN` secret. | `.github/workflows/seifhub-sync-upstream.yml` (new) | Fork only |
| Trusted OAuth clients | An `OA_OAUTH_CLIENTS` entry with `"trusted": true` (the operator's own app, e.g. Lumen Chat) gets its code from `GET /oauth/authorize` without the consent page, after the same request checks, sign-in, `mcp.connect` guard and audit (`trusted: true`). Lets the chat connect accounts with no click. | `packages/host/src/core/mcp/trusted-clients.ts` (new), `config.ts`, `oauth.ts` (6 lines), `packages/host/test/mcp-trusted-clients.test.ts` (new) | Not offered yet |

The sync runs only while `seifhub` is the fork's default branch (GitHub schedules run there) and Actions are
enabled on the fork.

Prefer host plugins (`seifhub/plugins/`, `OA_PLUGINS`) over core patches. Keep each patch one commit prefixed
`seifhub:`. After a sync, check with `git range-diff`.

## Deploying

Coolify deploys the `seifhub` branch. Deploy when you choose (ideally on an upstream release), after backing up the
data directory. For Lumen Chat set, on this server:
`OA_OAUTH_CLIENTS=[{"client_id":"lumen-chat","client_name":"Lumen Chat","redirect_uris":["https://<api>/api/chat/open-artifacts/callback"],"trusted":true}]`,
and on the chat API: `OPEN_ARTIFACTS_CLIENT_ID=lumen-chat`.
