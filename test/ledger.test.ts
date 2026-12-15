import { describe, expect, it } from 'vitest';
import { UsageLedger } from '../src/main/adapters/jsonl';

const counts = (total: number) => ({ input: total, output: 0, cacheRead: 0, cacheWrite: 0, total });

describe('UsageLedger', () => {
  it('sums today, the last seven local days, the last 24 hours and models; drops older days', () => {
    const ledger = new UsageLedger();
    const now = new Date(2026, 11, 15, 9, 30);
    ledger.add(new Date(2026, 11, 15, 9, 5), 'a', counts(10), 'opus');
    ledger.add(new Date(2026, 11, 15, 8, 0), 'b', counts(5), 'haiku');
    ledger.add(new Date(2026, 11, 14, 20, 0), 'b', counts(7), 'opus');
    ledger.add(new Date(2026, 11, 9, 12), 'c', counts(100));
    ledger.add(new Date(2026, 11, 8, 12), 'd', counts(1000));
    ledger.addToolCalls(new Date(2026, 11, 15, 9, 6), 3);

    const s = ledger.summarize(now);
    expect(s.today.total).toBe(15);
    expect(s.sessionsToday).toBe(2);
    expect(s.toolCallsToday).toBe(3);
    expect(s.last7Days.total).toBe(122);
    expect(s.daily.map((d) => d.total)).toEqual([100, 0, 0, 0, 0, 7, 15]);
    expect(s.hourly[23]).toBe(10);
    expect(s.hourly[22]).toBe(5);
    expect(s.hourly[23 - 13]).toBe(7);
    expect(s.modelsToday).toEqual([
      { model: 'opus', total: 10 },
      { model: 'haiku', total: 5 },
    ]);
  });
});
