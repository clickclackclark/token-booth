import { emptyCounts, type AgentUsage, type UsageSnapshot } from '../../shared/skin-api';
import { addCounts } from './jsonl';
import { ClaudeCodeAdapter } from './claude-code';
import { CodexAdapter } from './codex';
import { CursorAdapter } from './cursor';
import type { AgentAdapter } from './types';

/** Add a provider by writing an adapter and listing it here. */
export function createAdapters(): AgentAdapter[] {
  return [new ClaudeCodeAdapter(), new CodexAdapter(), new CursorAdapter()];
}

export async function buildSnapshot(adapters: AgentAdapter[], now = new Date()): Promise<UsageSnapshot> {
  const agents = await Promise.all(adapters.map((adapter) => readOne(adapter, now)));
  const installed = agents.filter((a) => a.status !== 'not-installed');
  const today = emptyCounts();
  const last7Days = emptyCounts();
  for (const agent of installed) {
    addCounts(today, agent.today);
    addCounts(last7Days, agent.last7Days);
  }
  return { generatedAt: now.toISOString(), agents: installed, totals: { today, last7Days } };
}

async function readOne(adapter: AgentAdapter, now: Date): Promise<AgentUsage> {
  const base = { id: adapter.id, name: adapter.name };
  const empty = { activity: 'idle' as const, today: emptyCounts(), last7Days: emptyCounts(), sessionsToday: 0, limits: [] };
  try {
    if (!(await adapter.detect())) return { ...base, ...empty, status: 'not-installed' };
    return { ...base, ...(await adapter.read(now)) };
  } catch (error) {
    return { ...base, ...empty, status: 'error', note: error instanceof Error ? error.message : String(error) };
  }
}
