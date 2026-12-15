import { describe, expect, it } from 'vitest';
import { pathFromShellOutput, withStandardDirs } from '../src/main/shell';

describe('pathFromShellOutput', () => {
  it('reads PATH from between the markers, ignoring anything shell config printed', () => {
    const out = 'Welcome back!\n__TOKEN_BOOTH_PATH__/opt/homebrew/bin:/usr/bin__TOKEN_BOOTH_PATH__\nbye';
    expect(pathFromShellOutput(out)).toBe('/opt/homebrew/bin:/usr/bin');
  });

  it('gives up when the markers are missing or empty', () => {
    expect(pathFromShellOutput('/usr/bin:/bin')).toBeUndefined();
    expect(pathFromShellOutput('__TOKEN_BOOTH_PATH____TOKEN_BOOTH_PATH__')).toBeUndefined();
  });
});

describe('withStandardDirs', () => {
  it("adds the installers' folders after the shell's own PATH, without duplicates", () => {
    expect(withStandardDirs('/usr/bin:/opt/homebrew/bin', '/Users/me')).toBe(
      '/usr/bin:/opt/homebrew/bin:/Users/me/.local/bin:/usr/local/bin',
    );
  });

  it('still finds standard folders when the shell gave nothing', () => {
    expect(withStandardDirs('', '/Users/me')).toBe('/Users/me/.local/bin:/opt/homebrew/bin:/usr/local/bin');
  });
});
