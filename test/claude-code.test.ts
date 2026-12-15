import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClaudeCodeAdapter, parseClaudeLine, parseClaudeReset, parseUsageText } from '../src/main/adapters/claude-code';

const assistant = (over: Record<string, unknown> = {}, usage: Record<string, number> = {}, content: unknown[] = []) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: '2026-12-15T17:00:00.000Z',
    sessionId: 's1',
    requestId: 'req_1',
    message: {
      id: 'msg_1',
      model: 'claude-opus-5-5',
      content,
      usage: { input_tokens: 2, output_tokens: 710, cache_read_input_tokens: 158318, cache_creation_input_tokens: 1482, ...usage },
    },
    ...over,
  });

describe('parseClaudeLine', () => {
  it('reads all four token kinds and tool_use ids from an assistant line', () => {
    expect(parseClaudeLine(assistant({}, {}, [{ type: 'tool_use', id: 'toolu_1' }, { type: 'text' }]))).toMatchObject({
      sessionId: 's1',
      toolUseIds: ['toolu_1'],
      usage: {
        key: 'msg_1:req_1',
        model: 'claude-opus-5-5',
        counts: { input: 2, output: 710, cacheRead: 158318, cacheWrite: 1482, total: 160512 },
      },
    });
  });

  it('ignores user lines and junk, and leaves usage off zero-usage lines', () => {
    expect(parseClaudeLine(assistant({ type: 'user' }))).toBeNull();
    expect(parseClaudeLine('{not json')).toBeNull();
    const zero = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    expect(parseClaudeLine(assistant({}, zero))?.usage).toBeUndefined();
  });
});

describe('parseClaudeReset', () => {
  const now = new Date(2026, 11, 15, 14, 0);

  it('reads a date and time in local time', () => {
    expect(parseClaudeReset('Dec 15 at 4:50pm', now)).toBe(new Date(2026, 11, 15, 16, 50).getTime());
    expect(parseClaudeReset('Dec 18 at 4pm', now)).toBe(new Date(2026, 11, 18, 16, 0).getTime());
  });

  it('rolls a time-only reset to tomorrow once it has passed, and a past month into next year', () => {
    expect(parseClaudeReset('9am', now)).toBe(new Date(2026, 11, 16, 9, 0).getTime());
    expect(parseClaudeReset('Jan 2 at 1am', now)).toBe(new Date(2027, 0, 2, 1, 0).getTime());
  });

  it('gives up on text it does not recognise', () => {
    expect(parseClaudeReset('in a while', now)).toBeUndefined();
  });
});

describe('parseUsageText', () => {
  it('reads the session and weekly windows from `claude -p /usage`', () => {
    const text = [
      'You are currently using your subscription to power your Claude Code usage',
      '',
      'Current session: 7% used · 36m of 5h · resets Dec 15 at 4:50pm (America/Denver)',
      'Current week (all models): 18% used · day 4 of 7 · resets Dec 18 at 4pm (America/Denver)',
      'Current week (Fable): 29% used · resets Dec 18 at 4pm (America/Denver)',
      '  79%  Start fresh when you switch tasks · run /clear',
    ].join('\n');
    const now = new Date(2026, 11, 15, 14, 0);
    expect(parseUsageText(text, now)).toEqual([
      { label: '5-hour', percentUsed: 7, resetsAt: 'Dec 15 at 4:50pm', resetsAtMs: new Date(2026, 11, 15, 16, 50).getTime() },
      { label: 'Weekly · all models', percentUsed: 18, resetsAt: 'Dec 18 at 4pm', resetsAtMs: new Date(2026, 11, 18, 16).getTime() },
      { label: 'Weekly · Fable', percentUsed: 29, resetsAt: 'Dec 18 at 4pm', resetsAtMs: new Date(2026, 11, 18, 16).getTime() },
    ]);
  });
});

describe('ClaudeCodeAdapter', () => {
  it('counts a repeated response once, counts tool calls, and reads only new lines on the next pass', async () => {
    const root = mkdtempSync(join(tmpdir(), 'tb-claude-'));
    const project = join(root, 'projects', '-Users-me-app');
    mkdirSync(project, { recursive: true });
    const file = join(project, 's1.jsonl');
    const now = new Date('2026-12-15T19:00:00.000Z');
    const tool = [{ type: 'tool_use', id: 'toolu_1' }];
    writeFileSync(file, `${assistant({}, {}, tool)}\n${assistant({}, {}, tool)}\n`);

    const adapter = new ClaudeCodeAdapter(root);
    // Keep the test from spawning the real `claude` binary.
    (adapter as any).lastProbe = now.getTime();
    const first = await adapter.read(now);
    expect(first.today.total).toBe(160512);
    expect(first.sessionsToday).toBe(1);
    expect(first.toolCallsToday).toBe(1);
    expect(first.modelsToday).toEqual([{ model: 'claude-opus-5-5', total: 160512 }]);

    const small = { output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, input_tokens: 0 };
    writeFileSync(
      file,
      `${assistant({}, {}, tool)}\n${assistant({}, {}, tool)}\n${assistant({ requestId: 'req_2', sessionId: 's2', message: { id: 'msg_2', model: 'claude-haiku-5-5', usage: small } })}\n`,
    );
    const second = await adapter.read(now);
    expect(second.today.total).toBe(160522);
    expect(second.sessionsToday).toBe(2);
    expect(second.modelsToday.map((m) => m.model)).toEqual(['claude-opus-5-5', 'claude-haiku-5-5']);
    expect(second.hourly.reduce((a, b) => a + b, 0)).toBe(160522);
    expect(second.daily).toHaveLength(7);
  });
});
