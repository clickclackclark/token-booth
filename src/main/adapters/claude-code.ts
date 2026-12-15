import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LimitWindow, TokenCounts } from '../../shared/skin-api';
import { childEnv, which } from '../shell';
import { findRecentJsonl, JsonlTail, UsageLedger } from './jsonl';
import type { AgentAdapter } from './types';

const ACTIVE_WINDOW_MS = 2 * 60_000;
const SCAN_WINDOW_MS = 8 * 24 * 60 * 60_000;
const PROBE_INTERVAL_MS = 5 * 60_000;

export interface ClaudeLine {
  timestamp: Date;
  sessionId: string;
  /** Present on the line that carries a billed response's usage. */
  usage?: {
    /** message id + request id: Claude Code writes one response on several lines. */
    key: string;
    model?: string;
    counts: TokenCounts;
  };
  /** Ids of tool_use blocks on this line. */
  toolUseIds: string[];
}

/** Parses one transcript line; returns null for anything that is not an assistant line. */
export function parseClaudeLine(line: string): ClaudeLine | null {
  let row: any;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  if (row?.type !== 'assistant' || !row.timestamp || !row.message) return null;

  const content = Array.isArray(row.message.content) ? row.message.content : [];
  const toolUseIds = content
    .filter((block: any) => block?.type === 'tool_use' && typeof block.id === 'string')
    .map((block: any) => block.id as string);

  const parsed: ClaudeLine = { timestamp: new Date(row.timestamp), sessionId: row.sessionId ?? 'unknown', toolUseIds };
  const usage = row.message.usage;
  if (usage) {
    const counts: TokenCounts = {
      input: usage.input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
      total: 0,
    };
    counts.total = counts.input + counts.output + counts.cacheRead + counts.cacheWrite;
    if (counts.total > 0) {
      parsed.usage = { key: `${row.message.id ?? row.uuid}:${row.requestId ?? ''}`, model: row.message.model, counts };
    }
  }
  return parsed;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Turns Claude Code's reset text ("Dec 15 at 4:50pm", "4pm") into a local time. The text
 * names the user's own timezone, which is the one this process runs in.
 */
export function parseClaudeReset(text: string, now: Date): number | undefined {
  const match = text.match(/^(?:([A-Za-z]{3})[a-z]*\s+(\d{1,2})\s+at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (!match) return undefined;
  const [, mon, day, hour, minute, meridiem] = match;
  let h = Number(hour) % 12;
  if (meridiem.toLowerCase() === 'pm') h += 12;
  const when = new Date(now);
  when.setHours(h, Number(minute ?? 0), 0, 0);
  if (mon) {
    const month = MONTHS.indexOf(mon.toLowerCase());
    if (month < 0) return undefined;
    when.setMonth(month, Number(day));
    if (when.getTime() < now.getTime() - 24 * 60 * 60_000) when.setFullYear(when.getFullYear() + 1);
  } else if (when.getTime() < now.getTime()) {
    when.setDate(when.getDate() + 1);
  }
  return when.getTime();
}

/**
 * Parses the text of `claude -p /usage`, e.g.
 * `Current session: 7% used · 36m of 5h · resets Dec 15 at 4:50pm (America/Denver)`.
 */
export function parseUsageText(text: string, now: Date = new Date()): LimitWindow[] {
  const limits: LimitWindow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*Current (session|week \(([^)]+)\))\s*:\s*(\d+)% used(.*)$/i);
    if (!match) continue;
    const [, kind, scope, percent, rest] = match;
    const label = kind.toLowerCase() === 'session' ? '5-hour' : `Weekly · ${scope}`;
    const resetsAt = rest.match(/resets\s+(.+?)(?:\s+\([^)]*\))?\s*$/i)?.[1];
    limits.push({
      label,
      percentUsed: Number(percent),
      resetsAt,
      resetsAtMs: resetsAt ? parseClaudeReset(resetsAt, now) : undefined,
    });
  }
  return limits;
}

export class ClaudeCodeAdapter implements AgentAdapter {
  id = 'claude-code';
  name = 'Claude Code';

  private tail = new JsonlTail();
  private ledger = new UsageLedger();
  private seenResponses = new Set<string>();
  private seenTools = new Set<string>();
  private lastModel?: string;
  private lastModelAt = 0;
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

    for (const file of files) {
      lastWrite = Math.max(lastWrite, file.mtimeMs);
      for (const line of await this.tail.readNew(file.path).catch(() => [])) {
        const parsed = parseClaudeLine(line);
        if (!parsed) continue;
        const newTools = parsed.toolUseIds.filter((id) => !this.seenTools.has(id));
        newTools.forEach((id) => this.seenTools.add(id));
        if (newTools.length) this.ledger.addToolCalls(parsed.timestamp, newTools.length);

        const usage = parsed.usage;
        if (!usage || this.seenResponses.has(usage.key)) continue;
        this.seenResponses.add(usage.key);
        this.ledger.add(parsed.timestamp, parsed.sessionId, usage.counts, usage.model);
        if (usage.model && parsed.timestamp.getTime() >= this.lastModelAt) {
          this.lastModel = usage.model;
          this.lastModelAt = parsed.timestamp.getTime();
        }
      }
    }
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
