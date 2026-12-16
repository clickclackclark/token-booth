import { describe, expect, it } from 'vitest';
import { emptyCounts } from '../src/shared/skin-api';
import { buildSnapshot } from '../src/main/adapters';
import type { AgentAdapter } from '../src/main/adapters/types';

const now = new Date(2026, 11, 15, 12);

function fake(id: string, opts: { installed?: boolean; tokens?: number; fails?: boolean; limited?: boolean }): AgentAdapter {
  return {
    id,
    name: id,
    detect: async () => opts.installed ?? true,
    read: async () => {
      if (opts.fails) throw new Error('unreadable');
      const counts = { ...emptyCounts(), input: opts.tokens ?? 0, total: opts.tokens ?? 0 };
      return {
        status: 'connected',
        activity: 'idle',
        today: counts,
        last7Days: counts,
        sessionsToday: 0,
        toolCallsToday: 0,
        daily: [{ date: '2026-12-15', total: counts.total }],
        hourly: new Array(24).fill(0),
        modelsToday: [],
        limits: opts.limited ? [{ label: 'Monthly', percentUsed: 10 }] : [],
      };
    },
  };
}

describe('buildSnapshot', () => {
  it('lists only agents that recorded tokens in the last 7 days or report a limit', async () => {
    const snapshot = await buildSnapshot(
      [
        fake('used', { tokens: 500 }),
        fake('limit-only', { tokens: 0, limited: true }),
        fake('installed-but-unused', { tokens: 0 }),
        fake('missing', { installed: false }),
        fake('broken', { fails: true }),
      ],
      now,
    );
    expect(snapshot.agents.map((a) => a.id)).toEqual(['used', 'limit-only']);
    expect(snapshot.totals.today.total).toBe(500);
  });
});
