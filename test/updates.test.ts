import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ net: { fetch: vi.fn() } }));
const { isNewer, parseVersion } = await import('../src/main/updates');

describe('parseVersion', () => {
  it('reads release tags with or without the v', () => {
    expect(parseVersion('v0.1.2')).toEqual([0, 1, 2]);
    expect(parseVersion('10.0.3')).toEqual([10, 0, 3]);
  });

  it('ignores pre-releases and anything else', () => {
    expect(parseVersion('v0.2.0-beta.1')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
  });
});

describe('isNewer', () => {
  it('compares each part as a number, not as text', () => {
    expect(isNewer('v0.1.10', '0.1.9')).toBe(true);
    expect(isNewer('v0.2.0', '0.1.11')).toBe(true);
    expect(isNewer('v1.0.0', '0.9.9')).toBe(true);
  });

  it('is false for the same or an older release', () => {
    expect(isNewer('v0.1.1', '0.1.1')).toBe(false);
    expect(isNewer('v0.1.0', '0.1.1')).toBe(false);
  });

  it('is false when either side is not a plain version', () => {
    expect(isNewer('v0.2.0-beta.1', '0.1.1')).toBe(false);
    expect(isNewer('v0.2.0', 'dev')).toBe(false);
  });
});
