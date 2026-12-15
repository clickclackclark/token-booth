import type { CSSProperties } from 'react';
import type { Skin, SkinManifest, SkinTheme } from '@token-booth/skin-api';
import { SKIN_API_VERSION } from '@token-booth/skin-api';

const manifests = import.meta.glob<SkinManifest>('../../../skins/*/manifest.json', {
  eager: true,
  import: 'default',
});
const components = import.meta.glob<Skin>('../../../skins/*/index.tsx', {
  eager: true,
  import: 'default',
});

export interface LoadedSkin {
  manifest: SkinManifest;
  Component: Skin;
}

const DEFAULT_SKIN = 'neon-hud';

const ownComponent = (id: string): Skin | undefined => components[`../../../skins/${id}/index.tsx`];

/**
 * Every folder under skins/ on the current API version: a full skin with its own
 * index.tsx, or a theme-only skin that reuses another skin's layout.
 */
export const skins: LoadedSkin[] = Object.values(manifests)
  .filter((manifest) => manifest.apiVersion === SKIN_API_VERSION)
  .map((manifest) => ({ manifest, Component: ownComponent(manifest.layout ?? manifest.id) }))
  .filter((s): s is LoadedSkin => !!s.Component)
  .sort((a, b) => {
    if (a.manifest.id === DEFAULT_SKIN) return -1;
    if (b.manifest.id === DEFAULT_SKIN) return 1;
    return a.manifest.name.localeCompare(b.manifest.name);
  });

/** The theme as the CSS variables documented on SkinTheme. */
export function themeVariables(theme: SkinTheme): CSSProperties {
  const vars: Record<string, string> = {
    '--tb-surface': theme.surface,
    '--tb-text': theme.text,
    '--tb-muted': theme.muted,
    '--tb-accent': theme.accent,
    '--tb-live': theme.live,
    '--tb-font': theme.fontFamily,
    '--tb-mono': theme.monoFamily,
    '--tb-radius': `${theme.radius}px`,
  };
  theme.agents.forEach((color, i) => (vars[`--tb-agent-${i}`] = color));
  return vars as CSSProperties;
}
