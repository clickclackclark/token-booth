import type { CSSProperties } from 'react';
import type { AgentUsage, LimitWindow, SkinProps } from '@token-booth/skin-api';
import { formatTokens } from '@token-booth/skin-api';
import './style.css';

const ACCENTS: Record<string, string> = {
  'claude-code': '#ff9a62',
  codex: '#5ee6c2',
  cursor: '#9aa7ff',
};

export default function Nebula({ snapshot, mode }: SkinProps) {
  if (mode === 'compact') return <Compact snapshot={snapshot} />;

  const agents = snapshot?.agents ?? [];
  const headline = pickHeadlineLimit(agents);

  return (
    <div className="nebula-card">
      <header className="nebula-header">
        <span className="nebula-title">TOKEN BOOTH</span>
        <span className="nebula-live" aria-hidden={!agents.some((a) => a.activity === 'active')}>
          {agents.some((a) => a.activity === 'active') ? 'LIVE' : ''}
        </span>
      </header>

      <section className="nebula-hero">
        <Gauge limit={headline} />
        <div className="nebula-hero-stats">
          <Stat label="Today" value={snapshot ? formatTokens(snapshot.totals.today.total) : '—'} />
          <Stat label="7 days" value={snapshot ? formatTokens(snapshot.totals.last7Days.total) : '—'} />
        </div>
      </section>

      <ul className="nebula-agents">
        {!snapshot && <li className="nebula-empty">Scanning for agents…</li>}
        {snapshot && agents.length === 0 && (
          <li className="nebula-empty">No agents found. Install Claude Code or Codex and use it once.</li>
        )}
        {agents.map((agent) => (
          <AgentRow key={agent.id} agent={agent} maxToday={maxToday(agents)} />
        ))}
      </ul>
    </div>
  );
}

function Compact({ snapshot }: Pick<SkinProps, 'snapshot'>) {
  const agents = snapshot?.agents ?? [];
  const active = agents.some((a) => a.activity === 'active');
  const limit = pickHeadlineLimit(agents);
  return (
    <div className="nebula-pill">
      <span className={`nebula-dot ${active ? 'nebula-dot-on' : ''}`} aria-label={active ? 'An agent is working' : 'Idle'} />
      <span className="nebula-pill-value">{snapshot ? formatTokens(snapshot.totals.today.total) : '—'}</span>
      <span className="nebula-pill-label">today</span>
      {limit && (
        <span className="nebula-pill-limit" style={{ color: limitColor(limit.percentUsed) }}>
          {limit.percentUsed}%
        </span>
      )}
    </div>
  );
}

function Gauge({ limit }: { limit?: LimitWindow }) {
  const pct = limit?.percentUsed ?? 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="nebula-gauge" role="img" aria-label={limit ? `${limit.label}: ${pct}% used` : 'No plan limit reported'}>
      <svg viewBox="0 0 84 84" width="84" height="84" aria-hidden="true">
        <circle cx="42" cy="42" r={radius} className="nebula-gauge-track" />
        <circle
          cx="42"
          cy="42"
          r={radius}
          className="nebula-gauge-fill"
          stroke={limitColor(pct)}
          strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
        />
      </svg>
      <div className="nebula-gauge-label">
        <strong>{limit ? `${pct}%` : '—'}</strong>
        <span>{limit ? limit.label.split(' · ')[0] : 'limit'}</span>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="nebula-stat">
      <span className="nebula-stat-value">{value}</span>
      <span className="nebula-stat-label">{label}</span>
    </div>
  );
}

function AgentRow({ agent, maxToday }: { agent: AgentUsage; maxToday: number }) {
  const accent = ACCENTS[agent.id] ?? '#c3a6ff';
  const share = maxToday > 0 ? agent.today.total / maxToday : 0;
  return (
    <li className="nebula-agent" style={{ '--accent': accent } as CSSProperties}>
      <div className="nebula-agent-top">
        <span className={`nebula-dot ${agent.activity === 'active' ? 'nebula-dot-on' : ''}`} />
        <span className="nebula-agent-name">{agent.name}</span>
        {agent.status === 'connected' ? (
          <span className="nebula-agent-value">{formatTokens(agent.today.total)}</span>
        ) : (
          <span className="nebula-agent-note">{agent.note ?? agent.status}</span>
        )}
      </div>
      {agent.status === 'connected' && (
        <>
          <div className="nebula-bar" aria-hidden="true">
            <div className="nebula-bar-fill" style={{ width: `${Math.max(share * 100, agent.today.total ? 3 : 0)}%` }} />
          </div>
          <div className="nebula-agent-meta">
            <span>{agent.model ?? '—'}</span>
            <span>
              {agent.sessionsToday} session{agent.sessionsToday === 1 ? '' : 's'} · 7d {formatTokens(agent.last7Days.total)}
            </span>
          </div>
          {agent.limits.length > 0 && (
            <div className="nebula-limits">
              {agent.limits.map((l) => (
                <span key={l.label} title={l.resetsAt ? `Resets ${l.resetsAt}` : undefined}>
                  {l.label} <b style={{ color: limitColor(l.percentUsed) }}>{l.percentUsed}%</b>
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </li>
  );
}

function pickHeadlineLimit(agents: AgentUsage[]): LimitWindow | undefined {
  return agents.flatMap((a) => a.limits).sort((a, b) => b.percentUsed - a.percentUsed)[0];
}

function maxToday(agents: AgentUsage[]): number {
  return Math.max(0, ...agents.map((a) => a.today.total));
}

function limitColor(pct: number): string {
  if (pct >= 85) return '#ff6b81';
  if (pct >= 60) return '#ffc46b';
  return '#7cf0ff';
}
