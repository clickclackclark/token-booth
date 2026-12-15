import type { BrowserWindow } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { SkinManifest, UsageSnapshot, WidgetMode } from '../shared/skin-api';
import type { ShellView } from '../shared/widget';

/**
 * `npm run screenshots`: renders every skin in both sizes, on each face, against the
 * fixture snapshot and writes PNGs to screenshots/, then quits. Skin PRs attach these.
 */
export const screenshotDir = process.env.TOKEN_BOOTH_SCREENSHOTS;

export function fixtureSnapshot(): UsageSnapshot {
  const path = resolve(process.cwd(), 'test/fixtures/snapshot.json');
  const fixture = JSON.parse(readFileSync(path, 'utf8'));
  // Reset times in the fixture are offsets from now, so the "resets in" text stays stable.
  const now = Date.now();
  for (const agent of fixture.agents) {
    for (const limit of agent.limits) {
      if (typeof limit.resetsInMinutes === 'number') limit.resetsAtMs = now + limit.resetsInMinutes * 60_000;
      delete limit.resetsInMinutes;
    }
  }
  return fixture;
}

export async function captureAll(
  win: BrowserWindow,
  skins: SkinManifest[],
  show: (skinId: string, mode: WidgetMode, view: ShellView) => void,
): Promise<string[]> {
  const dir = resolve(process.cwd(), screenshotDir ?? 'screenshots');
  mkdirSync(dir, { recursive: true });
  const written: string[] = [];
  for (const skin of skins) {
    for (const mode of ['expanded', 'compact'] as const) {
      for (const view of ['summary', 'details', 'settings'] as const) {
        show(skin.id, mode, view);
        await new Promise((r) => setTimeout(r, 1400));
        const image = await win.webContents.capturePage();
        const file = join(dir, `${skin.id}-${mode}-${view}.png`);
        writeFileSync(file, image.toPNG());
        written.push(file);
      }
    }
  }
  return written;
}
