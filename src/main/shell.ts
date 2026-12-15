import { execFile } from 'node:child_process';
import { access, constants } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { join } from 'node:path';

let loginPath: Promise<string> | null = null;

/**
 * An app opened from Finder inherits launchd's minimal PATH, so CLIs installed in
 * ~/.local/bin or /opt/homebrew/bin are invisible. Ask the login shell once.
 */
export function getLoginPath(): Promise<string> {
  loginPath ??= new Promise((resolve) => {
    const shell = process.env.SHELL || '/bin/zsh';
    execFile(shell, ['-lc', 'printf %s "$PATH"'], { timeout: 5_000 }, (error, stdout) => {
      resolve(error || !stdout ? (process.env.PATH ?? '') : stdout);
    });
  });
  return loginPath;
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
