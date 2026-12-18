# SeifHub host plugins

Host plugins for the SeifHub deployment (`OA_PLUGINS`, see `docs/plugins.md`). Prefer a plugin here over a core
patch: upstream never touches this folder, so plugins never conflict when the fork syncs. List each one in
`PATCHES.md`.

Point `OA_PLUGINS` at a file here, e.g.
`[{"use": "/srv/open-artifacts/seifhub/plugins/<name>.mjs", "config": {...}}]` (secrets as `{"env": "NAME"}`).
