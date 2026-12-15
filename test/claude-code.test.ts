import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ClaudeCodeAdapter, parseClaudeLine, parseUsageText } from '../src/main/adapters/claude-code';

const assistant = (over: Record<string, unknown> = {}, usage: Record<string, number> = {}) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: '2026-12-15T10:00:00.000Z',
    sessionId: 's1',
    requestId: 'req_1',
    message: {
      id: 'msg_1',
      model: 'claude-opus-5-5',
      usage: { input_tokens: 2, output_tokens: 710, cache_read_input_tokens: 158318, cache_creation_input_tokens: 1482, ...usage },
    },
    ...over,
  });

describe('parseClaudeLine', () => {
  it('reads all four token kinds from an assistant line', () => {
    expect(parseClaudeLine(assistant())).toMatchObject({
      key: 'msg_1:req_1',
      sessionId: 's1',
      model: 'claude-opus-5-5',
      counts: { input: 2, output: 710, cacheRead: 158318, cacheWrite: 1482, total: 160512 },
    });
  });

  it('ignores user lines, zero-usage lines and junk', () => {
    expect(parseClaudeLine(assistant({ type: 'user' }))).toBeNull();
    expect(parseClaudeLine(assistant({}, { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }))).toBeNull();
    expect(parseClaudeLine('{not json')).toBeNull();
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
    expect(parseUsageText(text)).toEqual([
      { label: 'Session · 5h', percentUsed: 7, resetsAt: 'Dec 15 at 4:50pm' },
      { label: 'Week · all models', percentUsed: 18, resetsAt: 'Dec 18 at 4pm' },
      { label: 'Week · Fable', percentUsed: 29, resetsAt: 'Dec 18 at 4pm' },
    ]);
  });
});

describe('ClaudeCodeAdapter', () => {
  it('counts a repeated response once and only reads new lines on the next pass', async () => {
    const root = mkdtempSync(join(tmpdir(), 'tb-claude-'));
    const project = join(root, 'projects', '-Users-me-app');
    mkdirSync(project, { recursive: true });
    const file = join(project, 's1.jsonl');
    const now = new Date('2026-12-15T12:00:00.000Z');
    writeFileSync(file, `${assistant()}\n${assistant()}\n`);

    const adapter = new ClaudeCodeAdapter(root);
    // Keep the test from spawning the real `claude` binary.
    (adapter as any).lastProbe = now.getTime();
    const first = await adapter.read(now);
    expect(first.today.total).toBe(160512);
    expect(first.sessionsToday).toBe(1);

    writeFileSync(file, `${assistant()}\n${assistant()}\n${assistant({ requestId: 'req_2', sessionId: 's2' }, { output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, input_tokens: 0 })}\n`);
    const second = await adapter.read(now);
    expect(second.today.total).toBe(160522);
    expect(second.sessionsToday).toBe(2);
    expect(second.last7Days.total).toBe(160522);
  });
});
