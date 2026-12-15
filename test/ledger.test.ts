import { describe, expect, it } from 'vitest';
import { DailyLedger } from '../src/main/adapters/jsonl';

const counts = (total: number) => ({ input: total, output: 0, cacheRead: 0, cacheWrite: 0, total });

describe('DailyLedger', () => {
  it('sums today and the last seven local days, dropping older days', () => {
    const ledger = new DailyLedger();
    ledger.add('2026-12-15', 'a', counts(10));
    ledger.add('2026-12-15', 'b', counts(5));
    ledger.add('2026-12-09', 'c', counts(100));
    ledger.add('2026-12-08', 'd', counts(1000));
    const summary = ledger.summarize(new Date(2026, 11, 15, 9));
    expect(summary.today.total).toBe(15);
    expect(summary.sessionsToday).toBe(2);
    expect(summary.last7Days.total).toBe(115);
  });
});
