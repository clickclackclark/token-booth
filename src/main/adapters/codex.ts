import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LimitWindow, TokenCounts } from '../../shared/skin-api';
import { which } from '../shell';
import { findRecentJsonl, JsonlTail, UsageLedger } from './jsonl';
import type { AgentAdapter } from './types';

const ACTIVE_WINDOW_MS = 2 * 60_000;
const SCAN_WINDOW_MS = 8 * 24 * 60 * 60_000;
const TOOL_CALL_TYPES = new Set(['function_call', 'custom_tool_call', 'local_shell_call', 'web_search_call']);

export type CodexLine =
  | { kind: 'usage'; timestamp: Date; counts: TokenCounts; limits: LimitWindow[]; plan?: string }
  | { kind: 'model'; model: string }
  | { kind: 'tool-call'; timestamp: Date }
  | null;

/** "5-hour", "Weekly", "Monthly", or the window in hours or days. */
export function codexWindowLabel(minutes: number | undefined, fallback: string): string {
  if (!minutes) return fallback;
  if (minutes === 300) return '5-hour';
  if (minutes === 7 * 24 * 60) return 'Weekly';
  if (minutes >= 28 * 24 * 60 && minutes <= 31 * 24 * 60) return 'Monthly';
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}-hour`;
  return `${Math.round(minutes / (24 * 60))}-day`;
}

/**
 * Parses one line of a Codex CLI rollout file (`~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`).
 * Codex reports `input_tokens` inclusive of `cached_input_tokens`; they are split apart here.
 * Usage comes from `token_count` events only: the `token_usage_record` lines repeat it.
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
  if (row?.type === 'response_item' && TOOL_CALL_TYPES.has(payload?.type) && row.timestamp) {
    return { kind: 'tool-call', timestamp: new Date(row.timestamp) };
  }
  if (row?.type !== 'event_msg' || payload?.type !== 'token_count') return null;

  const last = payload.info?.last_token_usage;
  if (!last || !row.timestamp) return null;
  const cached = last.cached_input_tokens ?? 0;
  const counts: TokenCounts = {
    input: Math.max(0, (last.input_tokens ?? 0) - cached),
    output: last.output_tokens ?? 0,
    cacheRead: cached,
    cacheWrite: last.cache_write_input_tokens ?? 0,
    total: 0,
  };
  counts.total = counts.input + counts.output + counts.cacheRead + counts.cacheWrite;

  const limits: LimitWindow[] = [];
  for (const name of ['primary', 'secondary']) {
    const window = payload.rate_limits?.[name];
    if (typeof window?.used_percent !== 'number') continue;
    limits.push({
      label: codexWindowLabel(window.window_minutes, name === 'primary' ? 'Primary' : 'Secondary'),
      percentUsed: Math.round(window.used_percent),
      resetsAtMs: typeof window.resets_at === 'number' ? window.resets_at * 1000 : undefined,
    });
  }
  const plan = typeof payload.rate_limits?.plan_type === 'string' ? payload.rate_limits.plan_type : undefined;
  return { kind: 'usage', timestamp: new Date(row.timestamp), counts, limits, plan };
}

export class CodexAdapter implements AgentAdapter {
  id = 'codex';
  name = 'Codex';

  private tail = new JsonlTail();
  private ledger = new UsageLedger();
  private lastModel?: string;
  private plan?: string;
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
      let fileModel = this.lastModel;
      for (const line of await this.tail.readNew(file.path).catch(() => [])) {
        const parsed = parseCodexLine(line);
        if (parsed?.kind === 'model') fileModel = this.lastModel = parsed.model;
        if (parsed?.kind === 'tool-call') this.ledger.addToolCalls(parsed.timestamp);
        if (parsed?.kind === 'usage') {
          this.ledger.add(parsed.timestamp, file.path, parsed.counts, fileModel);
          if (parsed.limits.length) this.limits = parsed.limits;
          if (parsed.plan) this.plan = parsed.plan;
        }
      }
    }
    return {
      status: 'connected' as const,
      activity: now.getTime() - lastWrite < ACTIVE_WINDOW_MS ? ('active' as const) : ('idle' as const),
      model: this.lastModel,
      plan: this.plan,
      limits: this.limits,
      ...this.ledger.summarize(now),
    };
  }
}
