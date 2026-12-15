import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CopilotAdapter, copilotMonth, copilotRequests, replayCopilotSession } from '../src/main/adapters/copilot';

// Shapes copied from VS Code's chat session logs (Copilot Chat, December 2026); text and numbers are made up.
const NOW = new Date('2026-12-15T16:30:00');
const AT = new Date('2026-12-15T16:22:00').getTime();

const snapshot = (requests: unknown[] = []) => ({
  kind: 0,
  v: {
    version: 3,
    creationDate: AT,
    initialLocation: 'panel',
    responderUsername: 'GitHub Copilot',
    sessionId: 'session-1',
    hasPendingEdits: false,
    requests,
    pendingRequests: [],
    inputState: { attachments: [], inputText: '', selections: [] },
  },
});

const request = (overrides: Record<string, unknown> = {}) => ({
  requestId: 'request-1',
  timestamp: AT,
  modelId: 'copilot/auto',
  message: { text: 'Example prompt' },
  response: [
    { kind: 'thinking', value: '' },
    { kind: 'toolInvocationSerialized', toolId: 'read_file' },
    { kind: 'toolInvocationSerialized', toolId: 'run_in_terminal' },
    { value: 'Example reply' },
  ],
  result: { metadata: { promptTokens: 1000, outputTokens: 50, resolvedModel: 'gpt-5.2' } },
  promptTokens: 1000,
  completionTokens: 50,
  copilotCredits: 0.04,
  ...overrides,
});

const log = (...ops: unknown[]) => ops.map((op) => JSON.stringify(op)).join('\n') + '\n';

describe('replayCopilotSession', () => {
  it('applies appends (kind 2) and sets (kind 1) on top of the snapshot', () => {
    const session = replayCopilotSession(
      log(
        snapshot(),
        { kind: 1, k: ['customTitle'], v: 'A title' },
        { kind: 2, k: ['requests'], v: [request({ promptTokens: undefined, completionTokens: undefined })] },
        { kind: 1, k: ['requests', 0, 'promptTokens'], v: 2000 },
        { kind: 1, k: ['requests', 0, 'completionTokens'], v: 120 },
      ),
    );
    expect(session.customTitle).toBe('A title');
    expect(session.requests[0]).toMatchObject({ promptTokens: 2000, completionTokens: 120 });
  });

  it('reads an older single-file .json session, pretty-printed', () => {
    const session = replayCopilotSession(JSON.stringify(snapshot([request()]).v, null, 2));
    expect(session.requests).toHaveLength(1);
  });

  it('skips lines it cannot parse or apply', () => {
    const session = replayCopilotSession(log(snapshot()) + 'not json\n' + log({ kind: 1, k: ['missing', 'path'], v: 1 }));
    expect(session.sessionId).toBe('session-1');
  });
});

describe('copilotRequests', () => {
  it('reads tokens, the resolved model and tool calls', () => {
    expect(copilotRequests(snapshot([request()]).v)).toEqual([
      {
        requestId: 'request-1',
        sessionId: 'session-1',
        at: new Date(AT),
        model: 'gpt-5.2',
        counts: { input: 1000, output: 50, cacheRead: 0, cacheWrite: 0, total: 1050 },
        toolCalls: 2,
        credits: 0.04,
      },
    ]);
  });

  it('falls back to the picked model without its copilot/ prefix', () => {
    const [parsed] = copilotRequests(snapshot([request({ result: {}, modelId: 'copilot/claude-sonnet-5-5' })]).v);
    expect(parsed.model).toBe('claude-sonnet-5-5');
  });

  it('leaves out requests still running, which have no token counts yet', () => {
    expect(copilotRequests(snapshot([request({ promptTokens: undefined })]).v)).toEqual([]);
  });
});

describe('copilotMonth', () => {
  it('runs from the 1st of the month to the 1st of the next, in UTC', () => {
    expect(copilotMonth(new Date('2026-12-15T16:30:00Z'))).toEqual({
      startMs: Date.UTC(2026, 11, 1),
      resetsAtMs: Date.UTC(2027, 0, 1),
    });
  });

  it('uses the UTC month even when it is already next month locally or still last month', () => {
    expect(copilotMonth(new Date('2026-12-31T23:30:00-05:00')).startMs).toBe(Date.UTC(2027, 0, 1));
  });
});

describe('CopilotAdapter', () => {
  function userDir(): { root: string; write(workspace: string, name: string, text: string): void } {
    const root = mkdtempSync(join(tmpdir(), 'tb-copilot-'));
    mkdirSync(join(root, 'globalStorage', 'github.copilot-chat'), { recursive: true });
    return {
      root,
      write(workspace, name, text) {
        const dir = join(root, 'workspaceStorage', workspace, 'chatSessions');
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, name), text);
      },
    };
  }

  it('adds up credits since the 1st of the month only', async () => {
    const dir = userDir();
    const lastMonth = request({ requestId: 'old', timestamp: Date.UTC(2026, 10, 30, 12), copilotCredits: 5 });
    dir.write('ws1', 'a.jsonl', log(snapshot([request(), lastMonth])));
    const [counter] = (await new CopilotAdapter([dir.root]).read(NOW)).counters ?? [];
    expect(counter.value).toBe(0.04);
  });

  it('totals requests across workspaces and counts each request once', async () => {
    const dir = userDir();
    dir.write('ws1', 'a.jsonl', log(snapshot([request()])));
    const second = request({ requestId: 'request-2', promptTokens: 300, completionTokens: 30 });
    dir.write('ws2', 'b.jsonl', log({ kind: 0, v: { ...snapshot().v, sessionId: 'session-2', requests: [second] } }));
    const adapter = new CopilotAdapter([dir.root]);
    expect(await adapter.detect()).toBe(true);

    const first = await adapter.read(NOW);
    expect(first.today.total).toBe(1050 + 330);
    expect(first.sessionsToday).toBe(2);
    expect(first.toolCallsToday).toBe(4);
    expect(first.modelsToday[0]).toEqual({ model: 'gpt-5.2', total: 1380 });
    expect(first.counters).toEqual([
      { label: 'Credits this month', value: 0.08, resetsAtMs: Date.UTC(2027, 0, 1), scope: 'VS Code on this Mac' },
    ]);

    // The same request written again, after VS Code rewrites the file, is not counted twice.
    dir.write('ws1', 'a.jsonl', log(snapshot([request()]), { kind: 1, k: ['customTitle'], v: 'Renamed' }));
    expect((await adapter.read(NOW)).today.total).toBe(1380);
  });

  it('is not detected without the Copilot Chat extension', async () => {
    const root = mkdtempSync(join(tmpdir(), 'tb-copilot-'));
    expect(await new CopilotAdapter([root]).detect()).toBe(false);
  });
});
