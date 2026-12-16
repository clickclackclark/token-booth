import { emptyCounts, type AgentUsage, type UsageSnapshot } from '../../shared/skin-api';
import { addCounts } from './jsonl';
import { ClaudeCodeAdapter } from './claude-code';
import { CodexAdapter } from './codex';
import { CopilotAdapter } from './copilot';
import { GrokBuildAdapter } from './grok-build';
import type { AgentAdapter } from './types';

/** Add a provider by writing an adapter and listing it here. */
export function createAdapters(): AgentAdapter[] {
  return [new ClaudeCodeAdapter(), new CodexAdapter(), new CopilotAdapter(), new GrokBuildAdapter()];
}

export async function buildSnapshot(adapters: AgentAdapter[], now = new Date()): Promise<UsageSnapshot> {
  const agents = await Promise.all(adapters.map((adapter) => readOne(adapter, now)));
  for (const agent of agents) {
    if (agent.status === 'error') console.warn(`[token-booth] ${agent.name}: ${agent.note}`);
  }
  const shown = agents.filter(isShown);
  const today = emptyCounts();
  const last7Days = emptyCounts();
  const hourly = new Array<number>(24).fill(0);
  const daily = shown.find((a) => a.daily.length)?.daily.map((d) => ({ date: d.date, total: 0 })) ?? [];
  for (const agent of shown) {
    addCounts(today, agent.today);
    addCounts(last7Days, agent.last7Days);
    agent.hourly.forEach((n, i) => (hourly[i] += n));
    agent.daily.forEach((d) => {
      const day = daily.find((t) => t.date === d.date);
      if (day) day.total += d.total;
    });
  }
  return { generatedAt: now.toISOString(), agents: shown, totals: { today, last7Days, daily, hourly } };
}

/** The widget shows an agent that recorded tokens on this machine in the last 7 days, or reports a plan limit. */
function isShown(agent: AgentUsage): boolean {
  return agent.status === 'connected' && (agent.last7Days.total > 0 || agent.limits.length > 0);
}

async function readOne(adapter: AgentAdapter, now: Date): Promise<AgentUsage> {
  const base = { id: adapter.id, name: adapter.name };
  const empty = {
    activity: 'idle' as const,
    today: emptyCounts(),
    last7Days: emptyCounts(),
    sessionsToday: 0,
    toolCallsToday: 0,
    daily: [],
    hourly: [],
    modelsToday: [],
    limits: [],
  };
  try {
    if (!(await adapter.detect())) return { ...base, ...empty, status: 'not-installed' };
    return { ...base, ...(await adapter.read(now)) };
  } catch (error) {
    return { ...base, ...empty, status: 'error', note: error instanceof Error ? error.message : String(error) };
  }
}
