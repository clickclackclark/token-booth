import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/main/shell', () => ({ which: async () => '/usr/local/bin/grok', childEnv: async () => ({}) }));

import { GrokBuildAdapter, parseGrokUsage } from '../src/main/adapters/grok-build';

// The shape `grok usage --json` printed in December 2026 (grok 2.0.21); the numbers are made up.
const usage = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    status: 'ok',
    plan: 'Team',
    period: 'monthly',
    usedPercent: 41.6,
    resetsAt: '2027-01-13T23:44:24Z',
    payAsYouGo: { mode: 'noPersonalLimit', usedCents: 0 },
    partialFailure: null,
    ...overrides,
  });

const NOW = new Date('2026-12-15T12:00:00Z');

describe('parseGrokUsage', () => {
  it('turns the plan limit into a limit window', () => {
    expect(parseGrokUsage(usage())).toEqual({
      plan: 'Team',
      limits: [{ label: 'Monthly', percentUsed: 42, resetsAtMs: Date.UTC(2027, 0, 13, 23, 44, 24) }],
    });
  });

  it('labels other periods and keeps the percentage between 0 and 100', () => {
    expect(parseGrokUsage(usage({ period: 'weekly', usedPercent: 0.12 }))?.limits[0]).toMatchObject({ label: 'Weekly', percentUsed: 0 });
    expect(parseGrokUsage(usage({ usedPercent: 130 }))?.limits[0].percentUsed).toBe(100);
  });

  it('ignores errors, missing numbers and output that is not JSON', () => {
    expect(parseGrokUsage(usage({ status: 'error' }))).toBeUndefined();
    expect(parseGrokUsage(usage({ usedPercent: undefined }))).toBeUndefined();
    expect(parseGrokUsage('Not signed in. Run grok login.')).toBeUndefined();
  });
});

describe('GrokBuildAdapter', () => {
  it('shows the limit once the probe finishes, with no tokens', async () => {
    const adapter = new GrokBuildAdapter(async () => usage());
    await adapter.probe(NOW);
    const read = await adapter.read(NOW);
    expect(read.limits).toHaveLength(1);
    expect(read.plan).toBe('Team');
    expect(read.today.total).toBe(0);
    expect(read.cacheTracked).toBe(false);
  });

  it('keeps the last known limit when a later probe fails', async () => {
    let fail = false;
    const adapter = new GrokBuildAdapter(async () => {
      if (fail) throw new Error('service not running');
      return usage();
    });
    await adapter.probe(NOW);
    fail = true;
    await adapter.probe(new Date(NOW.getTime() + 10 * 60_000));
    expect((await adapter.read(NOW)).limits[0].percentUsed).toBe(42);
  });

  it('is detected when the grok command is installed', async () => {
    expect(await new GrokBuildAdapter(async () => usage()).detect()).toBe(true);
  });
});
