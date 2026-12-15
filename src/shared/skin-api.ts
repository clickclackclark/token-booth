/**
 * The skin contract. Skins import from `@token-booth/skin-api` and nowhere else
 * in the app. A change here that removes or renames a field is a breaking change:
 * bump SKIN_API_VERSION and every skin's manifest `apiVersion` with it.
 */
import type { ComponentType } from 'react';

export const SKIN_API_VERSION = 2;

export interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** input + output + cacheRead + cacheWrite */
  total: number;
}

export interface LimitWindow {
  /** e.g. "5-hour", "Weekly · all models", "Monthly" */
  label: string;
  percentUsed: number;
  /** When the window refills, as epoch milliseconds, when the provider gives a parseable time. */
  resetsAtMs?: number;
  /** The provider's own reset text, e.g. "Dec 15 at 4:50pm". Shown when resetsAtMs is missing. */
  resetsAt?: string;
}

/**
 * A running total with no known allowance, so there is no percentage to draw,
 * e.g. Copilot credits used this month.
 */
export interface UsageCounter {
  /** e.g. "Credits this month" */
  label: string;
  value: number;
  /** When it starts again from zero, as epoch milliseconds. */
  resetsAtMs?: number;
  /** Set when the total covers only part of the agent's usage, e.g. "VS Code on this Mac". */
  scope?: string;
}

export interface DayTotal {
  /** Local calendar day, "2026-12-15". */
  date: string;
  total: number;
}

export interface ModelShare {
  /** The model id as the provider reports it, e.g. "claude-opus-5-5". */
  model: string;
  total: number;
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
  /** Most recent model the agent used. */
  model?: string;
  /** Subscription plan, when the provider records it locally (e.g. "plus"). */
  plan?: string;
  today: TokenCounts;
  last7Days: TokenCounts;
  sessionsToday: number;
  toolCallsToday: number;
  /** Seven entries, oldest first, ending today. */
  daily: DayTotal[];
  /** Tokens per hour for the last 24 hours, oldest first; the last entry is the current hour. */
  hourly: number[];
  /** Today's tokens by model, largest first. */
  modelsToday: ModelShare[];
  /** Plan or rate-limit windows, shortest window first. Empty when the provider exposes none. */
  limits: LimitWindow[];
  /** False when the agent records no cache reads or writes, so a cache hit rate would be a made-up 0%. */
  cacheTracked?: boolean;
  /** Totals with no known allowance. Show them where limits would go; never as a percentage. */
  counters?: UsageCounter[];
  /** One short line for `no-data` and `error` states. */
  note?: string;
}

export interface UsageSnapshot {
  /** ISO timestamp of when the main process built this snapshot. */
  generatedAt: string;
  /** Installed agents only. */
  agents: AgentUsage[];
  totals: { today: TokenCounts; last7Days: TokenCounts; daily: DayTotal[]; hourly: number[] };
}

export type WidgetMode = 'expanded' | 'compact';

/**
 * Which face of the card a skin is drawing. The app flips between them;
 * the skin only renders the face it is asked for.
 */
export type SkinView = 'summary' | 'details';

/** User preferences from the settings page. Skins should honour every one. */
export interface Preferences {
  showResetTimes: boolean;
}

export interface SkinActions {
  /** Flip the card to one agent's details. */
  openDetails(agentId: string): void;
  /** Flip back to the summary. */
  back(): void;
}

export interface SkinProps {
  /** null until the first scan finishes. */
  snapshot: UsageSnapshot | null;
  mode: WidgetMode;
  view: SkinView;
  /** Set when view is 'details'. */
  agentId?: string;
  preferences: Preferences;
  actions: SkinActions;
}

/**
 * A skin's colours and type. The app uses them for its own UI (settings page,
 * control bar) and exposes them to the skin as CSS variables: --tb-surface,
 * --tb-text, --tb-muted, --tb-accent, --tb-live, --tb-agent-0 … --tb-agent-3,
 * --tb-font, --tb-mono and --tb-radius.
 */
export interface SkinTheme {
  dark: boolean;
  /** Card colour, as #rrggbb. Text and muted must reach 4.5:1 against it. */
  surface: string;
  text: string;
  muted: string;
  accent: string;
  /** "Live" indicator colour. */
  live: string;
  /** Four agent colours, in the order Claude Code, Codex, Grok Build, GitHub Copilot; others reuse them. */
  agents: [string, string, string, string];
  fontFamily: string;
  monoFamily: string;
  /** Card corner radius in px. */
  radius: number;
}

export interface SkinManifest {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  apiVersion: number;
  theme: SkinTheme;
  /**
   * A theme-only skin names the skin whose layout it reuses and ships no index.tsx.
   * A full skin leaves this out.
   */
  layout?: string;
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

/** Share of prompt tokens served from cache, 0–100. */
export function cacheHitRate(counts: TokenCounts): number {
  const prompt = counts.input + counts.cacheRead + counts.cacheWrite;
  return prompt === 0 ? 0 : Math.round((counts.cacheRead / prompt) * 100);
}

/** Today's cache hit rate as "96%", or "—" for an agent that records no cache use. */
export function formatCacheHit(agent: AgentUsage): string {
  return agent.cacheTracked === false ? '—' : `${cacheHitRate(agent.today)}%`;
}

/** "resets in 1h 42m", "resets in 4d", or the provider's own text when no time was parsed. */
export function formatReset(limit: LimitWindow | UsageCounter, now: Date = new Date()): string | undefined {
  if (limit.resetsAtMs === undefined) return 'resetsAt' in limit && limit.resetsAt ? `resets ${limit.resetsAt}` : undefined;
  const minutes = Math.max(0, Math.round((limit.resetsAtMs - now.getTime()) / 60_000));
  if (minutes < 60) return `resets in ${minutes}m`;
  if (minutes < 48 * 60) return `resets in ${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `resets in ${Math.round(minutes / (24 * 60))}d`;
}

/** A counter's value for small spaces: "0.1", "12.4", "1,250". */
export function formatCounter(counter: UsageCounter): string {
  const { value } = counter;
  if (value === 0) return '0';
  if (value < 10) return String(Number(value.toFixed(2)));
  if (value < 100) return value.toFixed(1).replace(/\.0$/, '');
  return Math.round(value).toLocaleString('en-US');
}

/** Shortens a provider model id for display: "claude-opus-5-5" → "Opus 5.5". */
export function formatModel(model: string): string {
  const claude = model.match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/);
  if (claude) {
    const [, family, major, minor] = claude;
    return `${family[0].toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ''}`;
  }
  return model;
}
