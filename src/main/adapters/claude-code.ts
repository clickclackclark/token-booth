import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LimitWindow, TokenCounts } from '../../shared/skin-api';
import { childEnv, which } from '../shell';
import { DailyLedger, dayKey, findRecentJsonl, JsonlTail } from './jsonl';
import type { AgentAdapter } from './types';

const ACTIVE_WINDOW_MS = 2 * 60_000;
const SCAN_WINDOW_MS = 8 * 24 * 60 * 60_000;
const PROBE_INTERVAL_MS = 5 * 60_000;

export interface ClaudeUsageEntry {
  /** message id + request id: Claude Code can write one response on several lines. */
  key: string;
  timestamp: Date;
  sessionId: string;
  model?: string;
  counts: TokenCounts;
}

/** Parses one transcript line; returns null for anything that is not a billed assistant response. */
export function parseClaudeLine(line: string): ClaudeUsageEntry | null {
  let row: any;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  const usage = row?.message?.usage;
  if (row?.type !== 'assistant' || !usage || !row.timestamp) return null;

  const counts: TokenCounts = {
    input: usage.input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    total: 0,
  };
  counts.total = counts.input + counts.output + counts.cacheRead + counts.cacheWrite;
  if (counts.total === 0) return null;

  return {
    key: `${row.message.id ?? row.uuid}:${row.requestId ?? ''}`,
    timestamp: new Date(row.timestamp),
    sessionId: row.sessionId ?? 'unknown',
    model: row.message.model,
    counts,
  };
}

/**
 * Parses the text of `claude -p /usage`, e.g.
 * `Current session: 7% used · 36m of 5h · resets Dec 15 at 4:50pm (America/Denver)`.
 */
export function parseUsageText(text: string): LimitWindow[] {
  const limits: LimitWindow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*Current (session|week \(([^)]+)\))\s*:\s*(\d+)% used(.*)$/i);
    if (!match) continue;
    const [, kind, scope, percent, rest] = match;
    const label = kind.toLowerCase() === 'session' ? 'Session · 5h' : `Week · ${scope}`;
    const resets = rest.match(/resets\s+(.+?)(?:\s+\([^)]*\))?\s*$/i)?.[1];
    limits.push({ label, percentUsed: Number(percent), resetsAt: resets });
  }
  return limits;
}

export class ClaudeCodeAdapter implements AgentAdapter {
  id = 'claude-code';
  name = 'Claude Code';

  private tail = new JsonlTail();
  private ledger = new DailyLedger();
  private seen = new Set<string>();
  private lastModel?: string;
  private limits: LimitWindow[] = [];
  private lastProbe = 0;
  private probing = false;

  constructor(private root = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')) {}

  async detect(): Promise<boolean> {
    return existsSync(join(this.root, 'projects')) || (await which('claude')) !== null;
  }

  async read(now: Date) {
    const files = await findRecentJsonl(join(this.root, 'projects'), now.getTime() - SCAN_WINDOW_MS, 4);
    let lastWrite = 0;
    let latest: ClaudeUsageEntry | undefined;

    for (const file of files) {
      lastWrite = Math.max(lastWrite, file.mtimeMs);
      for (const line of await this.tail.readNew(file.path).catch(() => [])) {
        const entry = parseClaudeLine(line);
        if (!entry || this.seen.has(entry.key)) continue;
        this.seen.add(entry.key);
        this.ledger.add(dayKey(entry.timestamp), entry.sessionId, entry.counts);
        if (!latest || entry.timestamp > latest.timestamp) latest = entry;
      }
    }
    if (latest?.model) this.lastModel = latest.model;
    this.maybeProbe(now);

    return {
      status: 'connected' as const,
      activity: now.getTime() - lastWrite < ACTIVE_WINDOW_MS ? ('active' as const) : ('idle' as const),
      model: this.lastModel,
      limits: this.limits,
      ...this.ledger.summarize(now),
    };
  }

  /** `/usage` is answered by the CLI itself: no model call and no tokens spent. */
  private maybeProbe(now: Date): void {
    if (this.probing || now.getTime() - this.lastProbe < PROBE_INTERVAL_MS) return;
    this.probing = true;
    this.lastProbe = now.getTime();
    void (async () => {
      try {
        const claude = await which('claude');
        if (!claude) return;
        const env = await childEnv();
        const stdout = await new Promise<string>((resolve, reject) =>
          execFile(
            claude,
            ['-p', '/usage', '--output-format', 'json'],
            { cwd: homedir(), env, timeout: 30_000 },
            (error, out) => (error ? reject(error) : resolve(out)),
          ),
        );
        const result = JSON.parse(stdout)?.result;
        if (typeof result === 'string') this.limits = parseUsageText(result);
      } catch {
        // Keep the last known limits; the next probe tries again.
      } finally {
        this.probing = false;
      }
    })();
  }
}
