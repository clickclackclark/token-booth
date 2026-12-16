import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/main/shell', () => ({ which: async () => '/usr/local/bin/grok', childEnv: async () => ({}) }));

import { GrokBuildAdapter, grokUsageEntries, parseGrokUsage } from '../src/main/adapters/grok-build';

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

// The shape of ~/.grok/agent-host/sessions/<id>/usage.json (grok 2.0.21); the numbers are made up.
const totals = (input: number, output: number, cached: number) => ({
  inputTokens: input,
  outputTokens: output,
  cachedReadTokens: cached,
  cacheCreationTokens: 0,
  reasoningTokens: Math.round(output / 2),
  totalTokens: input + output,
  modelCalls: 2,
});
const sessionFile = (sessionId: string, turns: unknown[], session = totals(1000, 100, 600)) =>
  JSON.stringify({
    sessionId,
    updatedAt: '2026-12-15T11:30:00Z',
    session: { ...session, turnCount: turns.length, primaryModelId: 'grok-4.7', modelUsage: { 'grok-4.7': session } },
    turns,
  });
const turn = (n: number, endedAt: string, t = totals(500, 50, 300)) => ({
  turnNumber: n,
  endedAt,
  turnId: `turn-${n}`,
  ...t,
  turnCount: 1,
  primaryModelId: 'grok-4.7',
});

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

describe('grokUsageEntries', () => {
  it('places each turn at its end time', () => {
    const entries = grokUsageEntries(sessionFile('a', [turn(1, '2026-12-15T10:05:00Z'), turn(2, '2026-12-15T11:10:00Z')]));
    expect(entries.map((e) => [e.at.toISOString(), e.counts.total])).toEqual([
      ['2026-12-15T10:05:00.000Z', 550],
      ['2026-12-15T11:10:00.000Z', 550],
    ]);
    expect(entries[0].counts).toEqual({ input: 200, output: 50, cacheRead: 300, cacheWrite: 0, total: 550 });
  });

  it('counts the part of the session total its turns miss at the last update', () => {
    const zeroTurn = turn(1, '2026-12-15T10:05:00Z', totals(0, 0, 0));
    const entries = grokUsageEntries(sessionFile('a', [zeroTurn]));
    expect(entries).toHaveLength(1);
    expect(entries[0].at.toISOString()).toBe('2026-12-15T11:30:00.000Z');
    expect(entries[0].counts.total).toBe(1100);
  });

  it('ignores files it cannot read', () => {
    expect(grokUsageEntries('{')).toEqual([]);
    expect(grokUsageEntries(JSON.stringify({ updatedAt: 'x' }))).toEqual([]);
  });
});

describe('GrokBuildAdapter', () => {
  function grokHome(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), 'tb-grok-'));
    for (const [id, text] of Object.entries(files)) {
      mkdirSync(join(root, 'agent-host', 'sessions', id), { recursive: true });
      writeFileSync(join(root, 'agent-host', 'sessions', id, 'usage.json'), text);
    }
    return root;
  }

  it('shows the limit once the probe finishes', async () => {
    const adapter = new GrokBuildAdapter(async () => usage(), grokHome({}));
    await adapter.probe(NOW);
    const read = await adapter.read(NOW);
    expect(read.limits).toHaveLength(1);
    expect(read.plan).toBe('Team');
  });

  it("totals the CLI's sessions, with cached reads apart from input", async () => {
    const root = grokHome({
      a: sessionFile('a', [turn(1, '2026-12-15T10:05:00Z'), turn(2, '2026-12-15T11:10:00Z')]),
      b: sessionFile('b', [turn(1, '2026-12-15T09:00:00Z', totals(1000, 100, 600))]),
    });
    const read = await new GrokBuildAdapter(async () => usage(), root).read(NOW);
    expect(read.today).toEqual({ input: 800, output: 200, cacheRead: 1200, cacheWrite: 0, total: 2200 });
    expect(read.sessionsToday).toBe(2);
    expect(read.model).toBe('grok-4.7');
    expect(read.modelsToday).toEqual([{ model: 'grok-4.7', total: 2200 }]);
  });

  it('keeps the last known limit when a later probe fails', async () => {
    let fail = false;
    const adapter = new GrokBuildAdapter(async () => {
      if (fail) throw new Error('service not running');
      return usage();
    }, grokHome({}));
    await adapter.probe(NOW);
    fail = true;
    await adapter.probe(new Date(NOW.getTime() + 10 * 60_000));
    expect((await adapter.read(NOW)).limits[0].percentUsed).toBe(42);
  });

  it('is detected when the grok command is installed', async () => {
    expect(await new GrokBuildAdapter(async () => usage()).detect()).toBe(true);
  });
});
