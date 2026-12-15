import { describe, expect, it } from 'vitest';
import { cacheHitRate, emptyCounts, formatCacheHit, formatCounter, formatModel, formatReset, type AgentUsage } from '../src/shared/skin-api';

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

describe('formatCacheHit', () => {
  const agent = (cacheTracked?: boolean) =>
    ({ today: { ...emptyCounts(), input: 20, cacheRead: 80, total: 100 }, cacheTracked }) as AgentUsage;

  it('shows the rate for agents that record cache use', () => {
    expect(formatCacheHit(agent())).toBe('80%');
    expect(formatCacheHit(agent(true))).toBe('80%');
  });

  it('shows a dash, not 0%, for agents that record none', () => {
    expect(formatCacheHit(agent(false))).toBe('—');
  });
});

describe('formatCounter', () => {
  const counter = (value: number) => ({ label: 'Credits this month', value });

  it('keeps small totals readable and large ones whole', () => {
    expect(formatCounter(counter(0))).toBe('0');
    expect(formatCounter(counter(0.0969561))).toBe('0.1');
    expect(formatCounter(counter(3.456))).toBe('3.46');
    expect(formatCounter(counter(42.04))).toBe('42');
    expect(formatCounter(counter(1250.4))).toBe('1,250');
  });

  it('gives a counter reset time the same wording as a limit', () => {
    const now = new Date('2026-12-16T00:00:00Z');
    expect(formatReset({ ...counter(1), resetsAtMs: Date.UTC(2027, 0, 1) }, now)).toBe('resets in 16d');
  });
});
