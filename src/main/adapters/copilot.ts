import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { TokenCounts, UsageCounter } from '../../shared/skin-api';
import { UsageLedger } from './jsonl';
import type { AgentAdapter } from './types';

const ACTIVE_WINDOW_MS = 2 * 60_000;
const SCAN_WINDOW_MS = 8 * 24 * 60 * 60_000;

export interface CopilotRequest {
  requestId: string;
  sessionId: string;
  at: Date;
  model?: string;
  counts: TokenCounts;
  toolCalls: number;
  /** Premium credits the request used, when VS Code recorded them. */
  credits?: number;
}

/** GitHub resets Copilot allowances on the 1st of each month, 00:00 UTC. */
export function copilotMonth(now: Date): { startMs: number; resetsAtMs: number } {
  return {
    startMs: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    resetsAtMs: Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  };
}

/**
 * Rebuilds a chat session from VS Code's session log
 * (`workspaceStorage/<workspace>/chatSessions/<id>.jsonl`). The first line is a
 * snapshot; each later line sets a value at a path (kind 1) or appends items to
 * the list at a path (kind 2). Older VS Code versions wrote one plain `.json`
 * snapshot instead, which parses the same way.
 */
export function replayCopilotSession(text: string): any {
  try {
    const whole = JSON.parse(text);
    if (whole && typeof whole === 'object' && !('kind' in whole)) return whole;
  } catch {
    // A session log: one operation per line.
  }
  let session: any = null;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let op: any;
    try {
      op = JSON.parse(line);
    } catch {
      continue;
    }
    if (op?.kind === 0) {
      session = op.v;
    } else if (session && Array.isArray(op?.k) && op.k.length > 0) {
      const parent = walk(session, op.k.slice(0, -1));
      const key = op.k[op.k.length - 1];
      if (parent === undefined || parent === null) continue;
      if (op.kind === 1) {
        parent[key] = op.v;
      } else if (op.kind === 2 && Array.isArray(op.v)) {
        if (!Array.isArray(parent[key])) parent[key] = [];
        parent[key].push(...op.v);
      }
    }
  }
  return session;
}

function walk(root: any, path: (string | number)[]): any {
  let node = root;
  for (const key of path) {
    if (node === undefined || node === null) return undefined;
    node = node[key];
  }
  return node;
}

/** The requests in a session that VS Code recorded token counts for. Copilot reports no cache split. */
export function copilotRequests(session: any): CopilotRequest[] {
  const sessionId = typeof session?.sessionId === 'string' ? session.sessionId : 'copilot';
  const out: CopilotRequest[] = [];
  for (const request of Array.isArray(session?.requests) ? session.requests : []) {
    const prompt = request?.promptTokens;
    const completion = request?.completionTokens;
    if (typeof request?.requestId !== 'string' || typeof request.timestamp !== 'number') continue;
    if (typeof prompt !== 'number' || typeof completion !== 'number') continue;
    const resolved = request.result?.metadata?.resolvedModel;
    const model = typeof resolved === 'string' ? resolved : request.modelId;
    const toolCalls = Array.isArray(request.response)
      ? request.response.filter((part: any) => part?.kind === 'toolInvocationSerialized').length
      : 0;
    out.push({
      requestId: request.requestId,
      sessionId,
      at: new Date(request.timestamp),
      model: typeof model === 'string' ? model.replace(/^copilot\//, '') : undefined,
      counts: { input: prompt, output: completion, cacheRead: 0, cacheWrite: 0, total: prompt + completion },
      toolCalls,
      credits: typeof request.copilotCredits === 'number' ? request.copilotCredits : undefined,
    });
  }
  return out;
}

/** GitHub Copilot Chat in VS Code. The Copilot CLI keeps no token counts on disk. */
export class CopilotAdapter implements AgentAdapter {
  id = 'copilot';
  name = 'GitHub Copilot';

  private ledger = new UsageLedger();
  private seen = new Set<string>();
  private fileStamps = new Map<string, string>();
  private lastModel?: string;
  private lastModelAt = 0;
  private credits: { at: number; credits: number }[] = [];

  constructor(
    private userDirs = ['Code', 'Code - Insiders'].map((app) => join(homedir(), 'Library', 'Application Support', app, 'User')),
  ) {}

  async detect(): Promise<boolean> {
    return this.userDirs.some((dir) => existsSync(join(dir, 'globalStorage', 'github.copilot-chat')));
  }

  async read(now: Date) {
    let lastWrite = 0;
    const month = copilotMonth(now);
    const since = Math.min(now.getTime() - SCAN_WINDOW_MS, month.startMs);
    for (const file of await this.sessionFiles(since)) {
      lastWrite = Math.max(lastWrite, file.mtimeMs);
      const stamp = `${file.mtimeMs}:${file.size}`;
      if (this.fileStamps.get(file.path) === stamp) continue;
      this.fileStamps.set(file.path, stamp);
      const text = await readFile(file.path, 'utf8').catch(() => '');
      for (const request of copilotRequests(replayCopilotSession(text))) {
        if (this.seen.has(request.requestId)) continue;
        this.seen.add(request.requestId);
        this.ledger.add(request.at, request.sessionId, request.counts, request.model);
        if (request.toolCalls) this.ledger.addToolCalls(request.at, request.toolCalls);
        if (request.credits) this.credits.push({ at: request.at.getTime(), credits: request.credits });
        if (request.model && request.at.getTime() >= this.lastModelAt) {
          this.lastModel = request.model;
          this.lastModelAt = request.at.getTime();
        }
      }
    }
    return {
      status: 'connected' as const,
      activity: now.getTime() - lastWrite < ACTIVE_WINDOW_MS ? ('active' as const) : ('idle' as const),
      model: this.lastModel,
      limits: [],
      cacheTracked: false,
      counters: [this.creditsThisMonth(now)],
      ...this.ledger.summarize(now),
    };
  }

  private creditsThisMonth(now: Date): UsageCounter {
    const month = copilotMonth(now);
    this.credits = this.credits.filter((c) => c.at >= month.startMs);
    return {
      label: 'Credits this month',
      value: this.credits.reduce((sum, c) => sum + c.credits, 0),
      resetsAtMs: month.resetsAtMs,
      scope: 'VS Code on this Mac',
    };
  }

  /** Chats in a folder live under workspaceStorage; chats in an empty window, under globalStorage. */
  private async sessionFiles(sinceMs: number): Promise<{ path: string; mtimeMs: number; size: number }[]> {
    const dirs: string[] = [];
    for (const userDir of this.userDirs) {
      dirs.push(join(userDir, 'globalStorage', 'emptyWindowChatSessions'));
      const workspaces = await readdir(join(userDir, 'workspaceStorage')).catch(() => [] as string[]);
      for (const workspace of workspaces) dirs.push(join(userDir, 'workspaceStorage', workspace, 'chatSessions'));
    }
    const files: { path: string; mtimeMs: number; size: number }[] = [];
    for (const dir of dirs) {
      const names = await readdir(dir).catch(() => [] as string[]);
      for (const name of names) {
        if (!name.endsWith('.jsonl') && !name.endsWith('.json')) continue;
        const path = join(dir, name);
        const info = await stat(path).catch(() => null);
        if (info?.isFile() && info.mtimeMs >= sinceMs) files.push({ path, mtimeMs: info.mtimeMs, size: info.size });
      }
    }
    return files;
  }
}
