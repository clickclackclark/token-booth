import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyCounts, type DayTotal, type ModelShare, type TokenCounts } from '../../shared/skin-api';

/**
 * Reads append-only JSONL files incrementally: each call returns only the complete
 * lines written since the previous call for that path.
 */
export class JsonlTail {
  private positions = new Map<string, { offset: number; partial: string }>();

  async readNew(path: string): Promise<string[]> {
    const info = await stat(path);
    let pos = this.positions.get(path) ?? { offset: 0, partial: '' };
    if (info.size < pos.offset) pos = { offset: 0, partial: '' };
    if (info.size === pos.offset) return [];

    const handle = await open(path, 'r');
    try {
      const length = info.size - pos.offset;
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, pos.offset);
      const text = pos.partial + buffer.toString('utf8');
      const lines = text.split('\n');
      const partial = lines.pop() ?? '';
      this.positions.set(path, { offset: info.size, partial });
      return lines.filter((l) => l.trim() !== '');
    } finally {
      await handle.close();
    }
  }
}

export interface RecentFile {
  path: string;
  mtimeMs: number;
}

/** Walks `root` up to `maxDepth` levels for `.jsonl` files modified since `sinceMs`. */
export async function findRecentJsonl(
  root: string,
  sinceMs: number,
  maxDepth: number,
): Promise<RecentFile[]> {
  const found: RecentFile[] = [];
  async function walk(dir: string, depth: number): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory() && depth < maxDepth) {
        await walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        const info = await stat(full).catch(() => null);
        if (info && info.mtimeMs >= sinceMs) found.push({ path: full, mtimeMs: info.mtimeMs });
      }
    }
  }
  await walk(root, 0);
  return found;
}

/** Local-time calendar day, e.g. "2026-12-15". */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addCounts(into: TokenCounts, add: TokenCounts): void {
  into.input += add.input;
  into.output += add.output;
  into.cacheRead += add.cacheRead;
  into.cacheWrite += add.cacheWrite;
  into.total += add.total;
}

export interface LedgerSummary {
  today: TokenCounts;
  last7Days: TokenCounts;
  sessionsToday: number;
  toolCallsToday: number;
  daily: DayTotal[];
  hourly: number[];
  modelsToday: ModelShare[];
}

interface HourBucket {
  counts: TokenCounts;
  sessions: Set<string>;
  models: Map<string, number>;
  toolCalls: number;
}

const HOUR_MS = 60 * 60_000;

/**
 * Token counts bucketed by local hour, so today, the last 7 days, the last 24 hours
 * and per-model shares can all be summed without rereading files.
 */
export class UsageLedger {
  private hours = new Map<number, HourBucket>();

  add(at: Date, sessionId: string, counts: TokenCounts, model?: string): void {
    const bucket = this.bucket(at);
    addCounts(bucket.counts, counts);
    bucket.sessions.add(sessionId);
    if (model) bucket.models.set(model, (bucket.models.get(model) ?? 0) + counts.total);
  }

  addToolCalls(at: Date, count = 1): void {
    this.bucket(at).toolCalls += count;
  }

  summarize(now: Date): LedgerSummary {
    const todayKey = dayKey(now);
    const days: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      days.push(dayKey(d));
    }
    const dayTotals = new Map(days.map((d) => [d, 0]));
    const currentHour = hourStart(now);
    const hourly = new Array<number>(24).fill(0);
    const today = emptyCounts();
    const last7Days = emptyCounts();
    const sessions = new Set<string>();
    const models = new Map<string, number>();
    let toolCallsToday = 0;

    for (const [start, bucket] of this.hours) {
      const day = dayKey(new Date(start));
      if (!dayTotals.has(day)) {
        if (start < currentHour) this.hours.delete(start);
        continue;
      }
      addCounts(last7Days, bucket.counts);
      dayTotals.set(day, (dayTotals.get(day) ?? 0) + bucket.counts.total);
      const hoursAgo = Math.round((currentHour - start) / HOUR_MS);
      if (hoursAgo >= 0 && hoursAgo < 24) hourly[23 - hoursAgo] += bucket.counts.total;
      if (day === todayKey) {
        addCounts(today, bucket.counts);
        bucket.sessions.forEach((s) => sessions.add(s));
        bucket.models.forEach((n, m) => models.set(m, (models.get(m) ?? 0) + n));
        toolCallsToday += bucket.toolCalls;
      }
    }

    return {
      today,
      last7Days,
      sessionsToday: sessions.size,
      toolCallsToday,
      daily: days.map((date) => ({ date, total: dayTotals.get(date) ?? 0 })),
      hourly,
      modelsToday: [...models].map(([model, total]) => ({ model, total })).sort((a, b) => b.total - a.total),
    };
  }

  private bucket(at: Date): HourBucket {
    const start = hourStart(at);
    let bucket = this.hours.get(start);
    if (!bucket) {
      bucket = { counts: emptyCounts(), sessions: new Set(), models: new Map(), toolCalls: 0 };
      this.hours.set(start, bucket);
    }
    return bucket;
  }
}

function hourStart(date: Date): number {
  const d = new Date(date);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}
