## What this changes

<!-- One or two sentences. -->

## Type

- [ ] Skin (only `skins/<id>/` changed)
- [ ] App change

<!-- For a skin, fill in this section. Otherwise delete it. -->
## Skin

**Name / id:**

**Screenshots** (from `npm run screenshots`):

| | Expanded | Compact |
| - | -------- | ------- |
| Summary | <!-- screenshots/<id>-expanded-summary.png --> | <!-- screenshots/<id>-compact-summary.png --> |
| Details | <!-- screenshots/<id>-expanded-details.png --> | <!-- screenshots/<id>-compact-details.png --> |
| Settings | <!-- screenshots/<id>-expanded-settings.png --> | <!-- screenshots/<id>-compact-settings.png --> |

- [ ] `npm run check` passes
- [ ] Handles loading (`snapshot` is null), no agents, and agents with no limits ([SKINS.md § The data you get](../SKINS.md#the-data-you-get))
- [ ] Theme-only skin, or a full skin whose agent rows open details and whose details face has a visible way back (`actions.back()`)
- [ ] Hides reset times when `preferences.showResetTimes` is off
- [ ] Text contrast is at least 4.5:1, and colour is never the only signal
- [ ] Animation respects `prefers-reduced-motion`
- [ ] I wrote this skin, or have the right to contribute its assets and fonts under MIT

## Testing

<!-- The tests you ran or added. -->
