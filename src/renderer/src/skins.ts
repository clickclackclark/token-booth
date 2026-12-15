import type { Skin, SkinManifest } from '@token-booth/skin-api';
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

/** Every folder under skins/ with a manifest and an index.tsx, on the current API version. */
export const skins: LoadedSkin[] = Object.entries(manifests)
  .map(([path, manifest]) => ({
    manifest,
    Component: components[path.replace('manifest.json', 'index.tsx')],
  }))
  .filter((s): s is LoadedSkin => !!s.Component && s.manifest.apiVersion === SKIN_API_VERSION)
  .sort((a, b) => (a.manifest.id === 'nebula' ? -1 : a.manifest.name.localeCompare(b.manifest.name)));
