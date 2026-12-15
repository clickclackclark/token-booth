import { describe, expect, it } from 'vitest';
import { cacheHitRate, formatModel, formatReset } from '../src/shared/skin-api';

describe('skin helpers', () => {
  const now = new Date(2026, 11, 15, 14, 0);

  it('formats reset times relative to now, falling back to the provider text', () => {
    expect(formatReset({ label: '', percentUsed: 0, resetsAtMs: now.getTime() + 102 * 60_000 }, now)).toBe('resets in 1h 42m');
    expect(formatReset({ label: '', percentUsed: 0, resetsAtMs: now.getTime() + 25 * 60_000 }, now)).toBe('resets in 25m');
    expect(formatReset({ label: '', percentUsed: 0, resetsAtMs: now.getTime() + 4 * 86_400_000 }, now)).toBe('resets in 4d');
    expect(formatReset({ label: '', percentUsed: 0, resetsAt: 'Mon 9am' }, now)).toBe('resets Mon 9am');
    expect(formatReset({ label: '', percentUsed: 0 }, now)).toBeUndefined();
  });

  it('computes cache hit rate over prompt tokens only', () => {
    expect(cacheHitRate({ input: 10, cacheRead: 80, cacheWrite: 10, output: 500, total: 600 })).toBe(80);
    expect(cacheHitRate({ input: 0, cacheRead: 0, cacheWrite: 0, output: 0, total: 0 })).toBe(0);
  });

  it('shortens Claude model ids and leaves others alone', () => {
    expect(formatModel('claude-opus-5-5')).toBe('Opus 5.5');
    expect(formatModel('claude-sonnet-5-20261001')).toBe('Sonnet 5');
    expect(formatModel('gpt-6-luna')).toBe('gpt-6-luna');
  });
});
