import { describe, expect, it } from 'vitest';
import { codexWindowLabel, parseCodexLine } from '../src/main/adapters/codex';

// Shapes copied from a real Codex CLI 0.177 rollout file; the numbers are made up.
const tokenCount = (rateLimits: unknown) =>
  JSON.stringify({
    timestamp: '2026-12-15T20:35:04.186Z',
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { input_tokens: 2000, cached_input_tokens: 900, cache_write_input_tokens: 0, output_tokens: 80, reasoning_output_tokens: 0, total_tokens: 2080 },
        last_token_usage: { input_tokens: 1000, cached_input_tokens: 800, cache_write_input_tokens: 40, output_tokens: 50, reasoning_output_tokens: 0, total_tokens: 1050 },
        last_usage_includes_reasoning: true,
        model_context_window: 258400,
      },
      rate_limits: rateLimits,
    },
  });

describe('parseCodexLine', () => {
  it('splits cached input out of input tokens and reads cache writes', () => {
    expect(parseCodexLine(tokenCount(null))).toMatchObject({
      kind: 'usage',
      counts: { input: 200, cacheRead: 800, cacheWrite: 40, output: 50, total: 1090 },
      limits: [],
    });
  });

  it('reads rate-limit windows, reset times and the plan', () => {
    const parsed = parseCodexLine(
      tokenCount({
        limit_id: 'codex',
        primary: { used_percent: 12.4, window_minutes: 300, resets_at: 1799958902 },
        secondary: { used_percent: 40, window_minutes: 10080, resets_at: 1800000000 },
        plan_type: 'plus',
      }),
    );
    expect(parsed).toMatchObject({
      kind: 'usage',
      plan: 'plus',
      limits: [
        { label: '5-hour', percentUsed: 12, resetsAtMs: 1799958902000 },
        { label: 'Weekly', percentUsed: 40, resetsAtMs: 1800000000000 },
      ],
    });
  });

  it('reads the model from turn_context and counts tool calls', () => {
    expect(parseCodexLine(JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-6-luna', cwd: '/x' } }))).toEqual({
      kind: 'model',
      model: 'gpt-6-luna',
    });
    expect(
      parseCodexLine(JSON.stringify({ timestamp: '2026-12-15T20:35:03Z', type: 'response_item', payload: { type: 'custom_tool_call' } })),
    ).toMatchObject({ kind: 'tool-call' });
  });

  it('skips token_count events with no info, and the duplicate token_usage_record lines', () => {
    expect(parseCodexLine(JSON.stringify({ timestamp: 'x', type: 'event_msg', payload: { type: 'token_count', info: null } }))).toBeNull();
    expect(parseCodexLine(JSON.stringify({ timestamp: 'x', type: 'token_usage_record', payload: { usage: {} } }))).toBeNull();
  });
});

describe('codexWindowLabel', () => {
  it('names common windows', () => {
    expect(codexWindowLabel(300, 'Primary')).toBe('5-hour');
    expect(codexWindowLabel(10080, 'Primary')).toBe('Weekly');
    expect(codexWindowLabel(43200, 'Primary')).toBe('Monthly');
    expect(codexWindowLabel(undefined, 'Primary')).toBe('Primary');
  });
});
