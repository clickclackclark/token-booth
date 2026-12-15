# Agent instructions

- Building a skin: read [SKINS.md](SKINS.md) first. A skin changes only
  `skins/<id>/`, imports only `react`, `@token-booth/skin-api` and its own files,
  and prefixes every CSS class and keyframe with `<id>-`.
  `npm run validate:skins` checks this.
- Adapters in `src/main/adapters/` are read-only. Never write to an agent's
  files or settings.
- Before finishing, run `npm run check`. If you changed a skin, also run
  `npm run screenshots` and look at its six PNGs (summary, details and settings, in both sizes).
