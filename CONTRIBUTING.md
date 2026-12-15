# Contributing

There are two kinds of PRs, and each should be only one kind.

**A skin.** Follow [SKINS.md](SKINS.md). Your PR changes only `skins/<your-id>/`,
uses the **Skin** section of the PR template, and attaches screenshots from
`npm run screenshots`.

**App changes** (adapters, window behaviour, the skin API). Open an issue first
for anything larger than a fix, so we can agree on the shape before you build it.

- Run `npm run check` before pushing.
- Adapters stay read-only: no writing to an agent's files or settings.
- A new adapter or parser change comes with tests that feed it fixture lines.
- A change to `src/shared/skin-api.ts` that removes or renames a field bumps
  `SKIN_API_VERSION` and updates every skin in `skins/` in the same PR.
