import { open, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { emptyCounts, type TokenCounts } from '../../shared/skin-api';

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

/**
 * Token counts and session ids bucketed by local day, so "today" and
 * "last 7 days" can be summed without rereading files.
 */
export class DailyLedger {
  private days = new Map<string, { counts: TokenCounts; sessions: Set<string> }>();

  add(day: string, sessionId: string, counts: TokenCounts): void {
    let bucket = this.days.get(day);
    if (!bucket) {
      bucket = { counts: emptyCounts(), sessions: new Set() };
      this.days.set(day, bucket);
    }
    addCounts(bucket.counts, counts);
    bucket.sessions.add(sessionId);
  }

  summarize(now: Date): { today: TokenCounts; last7Days: TokenCounts; sessionsToday: number } {
    const today = dayKey(now);
    const window = new Set<string>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      window.add(dayKey(d));
    }
    const last7Days = emptyCounts();
    for (const [day, bucket] of this.days) {
      if (window.has(day)) addCounts(last7Days, bucket.counts);
      else if (day < today) this.days.delete(day);
    }
    const todayBucket = this.days.get(today);
    return {
      today: todayBucket ? { ...todayBucket.counts } : emptyCounts(),
      last7Days,
      sessionsToday: todayBucket?.sessions.size ?? 0,
    };
  }
}
