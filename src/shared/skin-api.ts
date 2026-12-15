/**
 * The skin contract. Skins import from `@token-booth/skin-api` and nowhere else
 * in the app. A change here that removes or renames a field is a breaking change:
 * bump SKIN_API_VERSION and every skin's manifest `apiVersion` with it.
 */
import type { ComponentType } from 'react';

export const SKIN_API_VERSION = 1;

export interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** input + output + cacheRead + cacheWrite */
  total: number;
}

export interface LimitWindow {
  /** e.g. "Session (5h)", "Week · all models" */
  label: string;
  percentUsed: number;
  /** Human-readable reset text from the provider, e.g. "Dec 15 at 4:50pm". */
  resetsAt?: string;
}

export type AgentStatus =
  /** Installed and we read usage from it. */
  | 'connected'
  /** Installed, but it keeps no token data we can read locally. */
  | 'no-data'
  | 'not-installed'
  | 'error';

export interface AgentUsage {
  id: string;
  name: string;
  status: AgentStatus;
  /** `active` when the agent wrote to a session in the last two minutes. */
  activity: 'active' | 'idle';
  /** Most recent model the agent used, as the provider reports it. */
  model?: string;
  today: TokenCounts;
  last7Days: TokenCounts;
  sessionsToday: number;
  /** Plan or rate-limit windows, when the provider exposes them. */
  limits: LimitWindow[];
  /** One short line for `no-data` and `error` states. */
  note?: string;
}

export interface UsageSnapshot {
  /** ISO timestamp of when the main process built this snapshot. */
  generatedAt: string;
  agents: AgentUsage[];
  totals: { today: TokenCounts; last7Days: TokenCounts };
}

export type WidgetMode = 'expanded' | 'compact';

export interface SkinProps {
  /** null until the first scan finishes. */
  snapshot: UsageSnapshot | null;
  mode: WidgetMode;
}

export interface SkinManifest {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  apiVersion: number;
}

export type Skin = ComponentType<SkinProps>;

export const emptyCounts = (): TokenCounts => ({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  total: 0,
});

/** Formats a token count for small spaces: 950, 12.4k, 3.1M, 1.2B. */
export function formatTokens(n: number): string {
  if (n < 1_000) return String(n);
  if (n < 1_000_000) return `${trim(n / 1_000)}k`;
  if (n < 1_000_000_000) return `${trim(n / 1_000_000)}M`;
  return `${trim(n / 1_000_000_000)}B`;
}

function trim(n: number): string {
  return n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, '');
}
