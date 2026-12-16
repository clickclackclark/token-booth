import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LimitWindow, TokenCounts } from '../../shared/skin-api';
import { childEnv, which } from '../shell';
import { UsageLedger } from './jsonl';
import type { AgentAdapter } from './types';

const PROBE_INTERVAL_MS = 5 * 60_000;
const ACTIVE_WINDOW_MS = 2 * 60_000;
const SCAN_WINDOW_MS = 8 * 24 * 60 * 60_000;

const PERIOD_LABELS: Record<string, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };

/** Reads the JSON printed by `grok usage --json`. */
export function parseGrokUsage(stdout: string): { limits: LimitWindow[]; plan?: string } | undefined {
  let usage: any;
  try {
    usage = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (usage?.status !== 'ok' || typeof usage.usedPercent !== 'number') return undefined;
  const resetsAtMs = typeof usage.resetsAt === 'string' ? Date.parse(usage.resetsAt) : NaN;
  const period = typeof usage.period === 'string' ? usage.period : '';
  return {
    plan: typeof usage.plan === 'string' ? usage.plan : undefined,
    limits: [
      {
        label: PERIOD_LABELS[period] ?? (period ? period[0].toUpperCase() + period.slice(1) : 'Plan'),
        percentUsed: Math.min(100, Math.max(0, Math.round(usage.usedPercent))),
        resetsAtMs: Number.isNaN(resetsAtMs) ? undefined : resetsAtMs,
      },
    ],
  };
}

export interface GrokUsageEntry {
  at: Date;
  sessionId: string;
  model?: string;
  counts: TokenCounts;
}

interface GrokTotals {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cacheCreationTokens?: number;
  totalTokens?: number;
}

const num = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

/** Grok's inputTokens already include cached reads; Token Booth counts those separately. */
function grokCounts(t: GrokTotals): TokenCounts {
  const cacheRead = num(t.cachedReadTokens);
  const input = Math.max(0, num(t.inputTokens) - cacheRead);
  const output = num(t.outputTokens);
  const cacheWrite = num(t.cacheCreationTokens);
  return { input, output, cacheRead, cacheWrite, total: num(t.totalTokens) || input + output + cacheRead + cacheWrite };
}

function minus(a: TokenCounts, b: TokenCounts): TokenCounts {
  const d = (k: keyof TokenCounts) => Math.max(0, a[k] - b[k]);
  return { input: d('input'), output: d('output'), cacheRead: d('cacheRead'), cacheWrite: d('cacheWrite'), total: d('total') };
}

/**
 * Reads a session's usage.json, written by the grok CLI. Tokens are placed at
 * the end of each turn. Any part of the session total the turns don't account
 * for (some turn records are written as zeros) is placed at the session's last
 * update, so the session total is always counted in full.
 */
export function grokUsageEntries(text: string): GrokUsageEntry[] {
  let usage: any;
  try {
    usage = JSON.parse(text);
  } catch {
    return [];
  }
  const sessionId = typeof usage?.sessionId === 'string' ? usage.sessionId : undefined;
  if (!sessionId || !usage.session) return [];
  const sessionModel: string | undefined = usage.session.primaryModelId;
  const entries: GrokUsageEntry[] = [];
  const counted: TokenCounts = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };

  for (const turn of Array.isArray(usage.turns) ? usage.turns : []) {
    const at = new Date(turn?.endedAt);
    const counts = grokCounts(turn ?? {});
    if (Number.isNaN(at.getTime()) || counts.total === 0) continue;
    entries.push({ at, sessionId, model: turn.primaryModelId ?? sessionModel, counts });
    for (const k of Object.keys(counted) as (keyof TokenCounts)[]) counted[k] += counts[k];
  }

  const rest = minus(grokCounts(usage.session), counted);
  const updatedAt = new Date(usage.updatedAt);
  if (rest.total > 0 && !Number.isNaN(updatedAt.getTime())) {
    entries.push({ at: updatedAt, sessionId, model: sessionModel, counts: rest });
  }
  return entries;
}

/**
 * Grok Build (formerly Cursor). The grok CLI saves each session's tokens in
 * ~/.grok/agent-host/sessions/<id>/usage.json; the Grok Build app saves none.
 * The plan limit comes from `grok usage --json`.
 */
export class GrokBuildAdapter implements AgentAdapter {
  id = 'grok-build';
  name = 'Grok Build';

  private files = new Map<string, { stamp: string; entries: GrokUsageEntry[] }>();
  private limits: LimitWindow[] = [];
  private plan?: string;
  private lastProbe = 0;
  private probing = false;

  constructor(
    private run: () => Promise<string> = runGrokUsage,
    private root = join(homedir(), '.grok'),
  ) {}

  async detect(): Promise<boolean> {
    return existsSync(join(this.root, 'agent-host', 'sessions')) || (await which('grok')) !== null;
  }

  async read(now: Date) {
    this.maybeProbe(now);
    const lastWrite = await this.refreshFiles(now);
    const ledger = new UsageLedger();
    let latest: GrokUsageEntry | undefined;
    for (const { entries } of this.files.values()) {
      for (const entry of entries) {
        ledger.add(entry.at, entry.sessionId, entry.counts, entry.model);
        if (entry.model && (!latest || entry.at > latest.at)) latest = entry;
      }
    }
    return {
      status: 'connected' as const,
      activity: now.getTime() - lastWrite < ACTIVE_WINDOW_MS ? ('active' as const) : ('idle' as const),
      model: latest?.model,
      plan: this.plan,
      limits: this.limits,
      ...ledger.summarize(now),
    };
  }

  /** Re-reads usage files that changed; returns when the newest one was written. */
  private async refreshFiles(now: Date): Promise<number> {
    const dir = join(this.root, 'agent-host', 'sessions');
    const since = now.getTime() - SCAN_WINDOW_MS;
    const seen = new Set<string>();
    let lastWrite = 0;
    for (const id of await readdir(dir).catch(() => [] as string[])) {
      const path = join(dir, id, 'usage.json');
      const info = await stat(path).catch(() => undefined);
      if (!info || info.mtimeMs < since) continue;
      seen.add(path);
      lastWrite = Math.max(lastWrite, info.mtimeMs);
      const stamp = `${info.mtimeMs}:${info.size}`;
      if (this.files.get(path)?.stamp === stamp) continue;
      const text = await readFile(path, 'utf8').catch(() => undefined);
      if (text !== undefined) this.files.set(path, { stamp, entries: grokUsageEntries(text) });
    }
    for (const path of this.files.keys()) if (!seen.has(path)) this.files.delete(path);
    return lastWrite;
  }

  /** Resolves once the probe has finished, so tests can wait for it. */
  probe(now: Date): Promise<void> {
    this.lastProbe = now.getTime();
    this.probing = true;
    return this.run()
      .then((stdout) => {
        const parsed = parseGrokUsage(stdout);
        if (!parsed) return;
        this.limits = parsed.limits;
        this.plan = parsed.plan;
      })
      .catch(() => {
        // Keep the last known limit; the next probe tries again.
      })
      .finally(() => {
        this.probing = false;
      });
  }

  private maybeProbe(now: Date): void {
    if (this.probing || now.getTime() - this.lastProbe < PROBE_INTERVAL_MS) return;
    void this.probe(now);
  }
}

/** `grok usage` asks Grok's own service: no prompt is sent and no credits are spent. */
async function runGrokUsage(): Promise<string> {
  const grok = await which('grok');
  if (!grok) throw new Error('grok not found');
  const env = await childEnv();
  return new Promise((resolve, reject) =>
    execFile(grok, ['usage', '--json'], { cwd: homedir(), env, timeout: 30_000 }, (error, out) =>
      error ? reject(error) : resolve(out),
    ),
  );
}
