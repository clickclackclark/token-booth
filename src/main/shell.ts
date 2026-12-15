import { execFile } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';

let loginPath: Promise<string> | null = null;

const MARKER = '__TOKEN_BOOTH_PATH__';

/** Where the official Claude Code, Codex and Homebrew installers put their commands. */
export const STANDARD_DIRS = ['.local/bin', '/opt/homebrew/bin', '/usr/local/bin'];

/**
 * An app opened from Finder inherits launchd's minimal PATH. Many people add
 * ~/.local/bin in ~/.zshrc, which only an interactive shell reads, so ask an
 * interactive login shell (as VS Code does) once, and add the standard install
 * folders in case the shell's config fails.
 */
export function getLoginPath(): Promise<string> {
  loginPath ??= new Promise((resolve) => {
    const shell = process.env.SHELL || '/bin/zsh';
    const script = `printf '${MARKER}%s${MARKER}' "$PATH"`;
    execFile(shell, ['-ilc', script], { timeout: 8_000 }, (error, stdout) => {
      const fromShell = error ? undefined : pathFromShellOutput(stdout);
      resolve(withStandardDirs(fromShell ?? process.env.PATH ?? '', homedir()));
    });
  });
  return loginPath;
}

/** Interactive shell config can print anything; PATH is what sits between the markers. */
export function pathFromShellOutput(stdout: string): string | undefined {
  const start = stdout.indexOf(MARKER);
  const end = stdout.indexOf(MARKER, start + MARKER.length);
  if (start < 0 || end < 0) return undefined;
  return stdout.slice(start + MARKER.length, end) || undefined;
}

export function withStandardDirs(path: string, home: string): string {
  const dirs = path.split(':').filter(Boolean);
  for (const dir of STANDARD_DIRS) {
    const full = dir.startsWith('/') ? dir : join(home, dir);
    if (!dirs.includes(full)) dirs.push(full);
  }
  return dirs.join(':');
}

export async function which(binary: string): Promise<string | null> {
  const path = await getLoginPath();
  for (const dir of path.split(':')) {
    if (!dir) continue;
    const candidate = join(dir, binary);
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // not in this dir
    }
  }
  return null;
}

/** Environment for a child CLI launched from the GUI app. */
export async function childEnv(): Promise<NodeJS.ProcessEnv> {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: await getLoginPath() };
  // `claude -p /usage` prints the cost summary instead of plan usage when USER is unset.
  env.USER ||= userInfo().username;
  return env;
}
