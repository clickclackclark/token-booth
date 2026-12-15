import { net } from 'electron';
import type { UpdateInfo } from '../shared/widget';

const LATEST_RELEASE_URL = 'https://api.github.com/repos/samanthajeet/token-booth/releases/latest';

export const INSTALL_COMMAND =
  'curl -fsSL https://raw.githubusercontent.com/samanthajeet/token-booth/main/install.sh | bash';
export const DMG_URL = 'https://github.com/samanthajeet/token-booth/releases/latest/download/Token-Booth.dmg';

/** Parses "v1.2.3" or "1.2.3". Pre-releases ("1.3.0-beta.1") and anything else give null. */
export function parseVersion(text: string): [number, number, number] | null {
  const match = text.trim().match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

/**
 * Asks GitHub for the latest release. Sends nothing about the user beyond the
 * request itself. Returns null when up to date or when the check fails.
 */
export async function checkForUpdate(currentVersion: string): Promise<UpdateInfo | null> {
  try {
    const response = await net.fetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Token-Booth' },
    });
    if (!response.ok) return null;
    const release = (await response.json()) as { tag_name?: unknown; html_url?: unknown; draft?: unknown };
    if (typeof release.tag_name !== 'string' || typeof release.html_url !== 'string' || release.draft) return null;
    if (!isNewer(release.tag_name, currentVersion)) return null;
    return { version: release.tag_name.replace(/^v/, ''), notesUrl: release.html_url };
  } catch {
    return null;
  }
}
