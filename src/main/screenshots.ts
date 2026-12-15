import type { BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { SkinManifest, UsageSnapshot, WidgetMode } from '../shared/skin-api';

/**
 * `npm run screenshots`: renders every skin in both modes against the fixture
 * snapshot and writes PNGs to screenshots/, then quits. Skin PRs attach these.
 */
export const screenshotDir = process.env.TOKEN_BOOTH_SCREENSHOTS;

export function fixtureSnapshot(): UsageSnapshot {
  const path = resolve(process.cwd(), 'test/fixtures/snapshot.json');
  return JSON.parse(readFileSync(path, 'utf8'));
}

export async function captureAll(
  win: BrowserWindow,
  skins: SkinManifest[],
  show: (skinId: string, mode: WidgetMode) => void,
): Promise<string[]> {
  const dir = resolve(process.cwd(), screenshotDir ?? 'screenshots');
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const skin of skins) {
    for (const mode of ['expanded', 'compact'] as const) {
      show(skin.id, mode);
      await new Promise((r) => setTimeout(r, 800));
      const image = await win.webContents.capturePage();
      const file = join(dir, `${skin.id}-${mode}.png`);
      writeFileSync(file, image.toPNG());
      written.push(file);
    }
  }
  return written;
}
