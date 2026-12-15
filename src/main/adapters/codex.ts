import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LimitWindow, TokenCounts } from '../../shared/skin-api';
import { which } from '../shell';
import { DailyLedger, dayKey, findRecentJsonl, JsonlTail } from './jsonl';
import type { AgentAdapter } from './types';

const ACTIVE_WINDOW_MS = 2 * 60_000;
const SCAN_WINDOW_MS = 8 * 24 * 60 * 60_000;

export type CodexLine =
  | { kind: 'usage'; timestamp: Date; counts: TokenCounts; limits: LimitWindow[] }
  | { kind: 'model'; model: string }
  | null;

/**
 * Parses one line of a Codex CLI rollout file (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`).
 * Codex reports `input_tokens` inclusive of `cached_input_tokens`; they are split apart here.
 */
export function parseCodexLine(line: string): CodexLine {
  let row: any;
  try {
    row = JSON.parse(line);
  } catch {
    return null;
  }
  const payload = row?.payload;
  if (row?.type === 'turn_context' && typeof payload?.model === 'string') {
    return { kind: 'model', model: payload.model };
  }
  if (row?.type !== 'event_msg' || payload?.type !== 'token_count') return null;

  const last = payload.info?.last_token_usage;
  if (!last || !row.timestamp) return null;
  const cached = last.cached_input_tokens ?? 0;
  const counts: TokenCounts = {
    input: Math.max(0, (last.input_tokens ?? 0) - cached),
    output: last.output_tokens ?? 0,
    cacheRead: cached,
    cacheWrite: 0,
    total: 0,
  };
  counts.total = counts.input + counts.output + counts.cacheRead;

  const limits: LimitWindow[] = [];
  for (const [name, window] of Object.entries<any>(payload.rate_limits ?? {})) {
    if (typeof window?.used_percent !== 'number') continue;
    const hours = window.window_minutes ? Math.round(window.window_minutes / 60) : undefined;
    limits.push({
      label: `${name === 'primary' ? 'Primary' : 'Secondary'}${hours ? ` · ${hours}h` : ''}`,
      percentUsed: Math.round(window.used_percent),
    });
  }
  return { kind: 'usage', timestamp: new Date(row.timestamp), counts, limits };
}

export class CodexAdapter implements AgentAdapter {
  id = 'codex';
  name = 'Codex';

  private tail = new JsonlTail();
  private ledger = new DailyLedger();
  private lastModel?: string;
  private limits: LimitWindow[] = [];

  constructor(private root = process.env.CODEX_HOME ?? join(homedir(), '.codex')) {}

  async detect(): Promise<boolean> {
    return existsSync(join(this.root, 'sessions')) || (await which('codex')) !== null;
  }

  async read(now: Date) {
    const files = await findRecentJsonl(join(this.root, 'sessions'), now.getTime() - SCAN_WINDOW_MS, 4);
    let lastWrite = 0;
    for (const file of files) {
      lastWrite = Math.max(lastWrite, file.mtimeMs);
      for (const line of await this.tail.readNew(file.path).catch(() => [])) {
        const parsed = parseCodexLine(line);
        if (parsed?.kind === 'model') this.lastModel = parsed.model;
        if (parsed?.kind === 'usage') {
          this.ledger.add(dayKey(parsed.timestamp), file.path, parsed.counts);
          if (parsed.limits.length) this.limits = parsed.limits;
        }
      }
    }
    return {
      status: 'connected' as const,
      activity: now.getTime() - lastWrite < ACTIVE_WINDOW_MS ? ('active' as const) : ('idle' as const),
      model: this.lastModel,
      limits: this.limits,
      ...this.ledger.summarize(now),
    };
  }
}
