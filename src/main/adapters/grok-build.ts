import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import type { LimitWindow } from '../../shared/skin-api';
import { childEnv, which } from '../shell';
import { UsageLedger } from './jsonl';
import type { AgentAdapter } from './types';

const PROBE_INTERVAL_MS = 5 * 60_000;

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

/**
 * Grok Build (formerly Cursor) keeps no token counts on disk, so this agent
 * shows only its plan limit, from `grok usage --json`.
 */
export class GrokBuildAdapter implements AgentAdapter {
  id = 'grok-build';
  name = 'Grok Build';

  private empty = new UsageLedger();
  private limits: LimitWindow[] = [];
  private plan?: string;
  private lastProbe = 0;
  private probing = false;

  constructor(private run: () => Promise<string> = runGrokUsage) {}

  async detect(): Promise<boolean> {
    return (await which('grok')) !== null;
  }

  async read(now: Date) {
    this.maybeProbe(now);
    return {
      status: 'connected' as const,
      activity: 'idle' as const,
      plan: this.plan,
      limits: this.limits,
      cacheTracked: false,
      ...this.empty.summarize(now),
    };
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
