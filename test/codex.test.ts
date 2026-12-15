import { describe, expect, it } from 'vitest';
import { parseCodexLine } from '../src/main/adapters/codex';

describe('parseCodexLine', () => {
  it('splits cached input out of input tokens', () => {
    const line = JSON.stringify({
      timestamp: '2026-12-15T10:00:00.000Z',
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: { last_token_usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 50, reasoning_output_tokens: 20, total_tokens: 1050 } },
        rate_limits: { primary: { used_percent: 12.4, window_minutes: 300 }, secondary: { used_percent: 40, window_minutes: 10080 } },
      },
    });
    expect(parseCodexLine(line)).toMatchObject({
      kind: 'usage',
      counts: { input: 200, cacheRead: 800, output: 50, cacheWrite: 0, total: 1050 },
      limits: [
        { label: 'Primary · 5h', percentUsed: 12 },
        { label: 'Secondary · 168h', percentUsed: 40 },
      ],
    });
  });

  it('reads the model from turn_context and skips token_count events with no info', () => {
    expect(parseCodexLine(JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-5.5-codex' } }))).toEqual({
      kind: 'model',
      model: 'gpt-5.5-codex',
    });
    expect(
      parseCodexLine(JSON.stringify({ timestamp: 'x', type: 'event_msg', payload: { type: 'token_count', info: null } })),
    ).toBeNull();
  });
});
