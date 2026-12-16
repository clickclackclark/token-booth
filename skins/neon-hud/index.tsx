import type { CSSProperties, ReactNode } from 'react';
import type { AgentUsage, LimitWindow, SkinProps, UsageCounter } from '@token-booth/skin-api';
import { formatCacheHit, formatCounter, formatModel, formatReset, formatTokens } from '@token-booth/skin-api';
import './style.css';

const AGENT_SLOTS: Record<string, number> = { 'claude-code': 0, codex: 1, 'grok-build': 2, cursor: 2, copilot: 3 };
const RING_RADII = [88, 71, 54, 37];

export default function NeonHud(props: SkinProps) {
  const { snapshot, view, agentId } = props;
  if (view === 'details') {
    const index = snapshot?.agents.findIndex((a) => a.id === agentId) ?? -1;
    const agent = index >= 0 ? snapshot!.agents[index] : undefined;
    if (agent) return <Details {...props} agent={agent} />;
  }
  return <Summary {...props} />;
}

/* ---------- summary (front) ---------- */

function Summary({ snapshot, mode, preferences, actions }: SkinProps) {
  const agents = (snapshot?.agents ?? []).slice(0, 4);
  const live = agents.some((a) => a.activity === 'active');
  const compact = mode === 'compact';

  return (
    <Card mode={mode} color="var(--tb-accent)">
      {!compact && (
        <header className="neon-hud-header">
          <span className="neon-hud-eyebrow">
            <span className={`neon-hud-dot ${live ? 'neon-hud-dot-live' : ''}`} aria-label={live ? 'An agent is working' : 'Idle'} />
            AGENT USAGE / TODAY
          </span>
          {agents.length > 0 && <span className="neon-hud-hint neon-hud-mono">CLICK AN AGENT FOR DETAILS</span>}
        </header>
      )}

      {!snapshot && <p className="neon-hud-empty">Scanning for agents…</p>}
      {snapshot && agents.length === 0 && (
        <p className="neon-hud-empty">No agents found. Install Claude Code or Codex and use it once.</p>
      )}

      {agents.length > 0 && compact && (
        <div className="neon-hud-rows">
          {agents.map((agent) => (
            <AgentRow key={agent.id} agent={agent} showFoot={false} showReset={false} onOpen={actions.openDetails} />
          ))}
        </div>
      )}

      {agents.length > 0 && !compact && (
        <div className="neon-hud-hero">
          <Rings agents={agents} total={snapshot!.totals.today.total} />
          <div className="neon-hud-rows">
            {agents.map((agent) => (
              <AgentRow key={agent.id} agent={agent} showFoot showReset={preferences.showResetTimes} onOpen={actions.openDetails} />
            ))}
          </div>
        </div>
      )}

      {snapshot && compact && (
        <footer className="neon-hud-footer neon-hud-mono">
          <span>{formatTokens(snapshot.totals.today.total)} TOKENS</span>
          <span>TODAY</span>
        </footer>
      )}

      {snapshot && !compact && (
        <footer className="neon-hud-week">
          <span className="neon-hud-label">
            LAST
            <br />7 DAYS
          </span>
          <Bars values={snapshot.totals.daily.map((d) => d.total)} highlightLast={1} label="Tokens per day, last 7 days" />
          <span className="neon-hud-week-total">
            <span className="neon-hud-label">TOTAL</span>
            <strong>{formatTokens(snapshot.totals.last7Days.total)}</strong>
          </span>
        </footer>
      )}
    </Card>
  );
}

function AgentRow({
  agent,
  showFoot,
  showReset,
  onOpen,
}: {
  agent: AgentUsage;
  showFoot: boolean;
  showReset: boolean;
  onOpen(id: string): void;
}) {
  const limit = agent.limits[0];
  const counter = limit ? undefined : agent.counters?.[0];
  const connected = agent.status === 'connected';
  const reset = limit && showReset ? formatReset(limit) : undefined;
  const counterReset = counter && showReset ? formatReset(counter)?.replace('resets in ', '') : undefined;
  const content = (
    <>
      <span className="neon-hud-row-top">
        <span className="neon-hud-name">
          <span className="neon-hud-swatch" />
          {agent.name}
        </span>
        <span className="neon-hud-value">
          {rowValue(agent)}
          {connected && <ChevronIcon />}
        </span>
      </span>
      {limit && (
        <span className="neon-hud-track">
          <span className="neon-hud-fill" style={{ width: `${limit.percentUsed}%` }} />
        </span>
      )}
      {showFoot && (
        <span className="neon-hud-row-foot neon-hud-mono">
          <span>{connected ? `${formatTokens(agent.today.total)} tok` : agent.note}</span>
          <span>
            {limit && [limit.label, reset?.replace('resets in ', '')].filter(Boolean).join(' · ')}
            {counter && [`${formatCounter(counter)} ${counter.label.toLowerCase()}`, counterReset].filter(Boolean).join(' · ')}
          </span>
        </span>
      )}
    </>
  );
  return connected ? (
    <button type="button" className="neon-hud-row neon-hud-row-button" style={agentStyle(agent)} onClick={() => onOpen(agent.id)} aria-label={`${agent.name}: ${rowValue(agent)}. Show details`}>
      {content}
    </button>
  ) : (
    <div className="neon-hud-row neon-hud-row-off" style={agentStyle(agent)}>
      {content}
    </div>
  );
}

function Rings({ agents, total }: { agents: AgentUsage[]; total: number }) {
  // A ring is a limit gauge, so only agents that report a limit get one.
  const limited = agents.filter((a) => a.limits[0]);
  const label = limited.map((a) => `${a.name} ${a.limits[0].percentUsed}% of ${a.limits[0].label} limit`).join(', ');
  return (
    <div className="neon-hud-rings">
      <svg width="200" height="200" viewBox="0 0 200 200" role="img" aria-label={label || 'No limits reported'}>
        {limited.length === 0 && <circle cx="100" cy="100" r={RING_RADII[0]} className="neon-hud-ring-track" />}
        {limited.map((agent, i) => {
          const r = RING_RADII[i];
          const c = 2 * Math.PI * r;
          const pct = agent.limits[0].percentUsed;
          return (
            <g key={agent.id} style={agentStyle(agent)}>
              <circle cx="100" cy="100" r={r} className="neon-hud-ring-track" />
              {/* A zero-length stroke with round caps still draws a dot. */}
              {pct > 0 && (
                <circle
                  cx="100"
                  cy="100"
                  r={r}
                  className="neon-hud-ring-fill"
                  strokeDasharray={`${(c * pct) / 100} ${c}`}
                  transform="rotate(-90 100 100)"
                />
              )}
            </g>
          );
        })}
      </svg>
      <div className="neon-hud-rings-center">
        <strong>{formatTokens(total)}</strong>
        <span className="neon-hud-label">TOKENS</span>
      </div>
    </div>
  );
}

/* ---------- details (back) ---------- */

function Details({ mode, preferences, actions, agent }: SkinProps & { agent: AgentUsage }) {
  const compact = mode === 'compact';
  const models = agent.modelsToday.slice(0, 3);
  const modelTotal = agent.modelsToday.reduce((n, m) => n + m.total, 0);
  const limits = agent.limits.slice(0, 2);
  const counters = (agent.counters ?? []).slice(0, 2);

  return (
    <Card mode={mode} color="var(--neon-hud-agent)" style={agentStyle(agent)}>
      <header className="neon-hud-header">
        <span className="neon-hud-title">
          <span className="neon-hud-swatch neon-hud-swatch-lg" />
          {compact ? <span className="neon-hud-eyebrow neon-hud-agent-text">{agent.name.toUpperCase()}</span> : <h2>{agent.name}</h2>}
          {agent.plan && !compact && <span className="neon-hud-badge">{agent.plan.toUpperCase()} PLAN</span>}
        </span>
        <button type="button" className="neon-hud-pill neon-hud-pill-agent" onClick={actions.back} aria-label="Flip card back to all agents">
          <BackIcon />
          {compact ? 'ALL' : 'ALL AGENTS'}
        </button>
      </header>

      <div className="neon-hud-limits">
        {limits.length === 0 && counters.length === 0 && <p className="neon-hud-empty">No plan limits reported by {agent.name}.</p>}
        {limits.length === 0 && counters.map((counter) => <Counter key={counter.label} counter={counter} showReset={preferences.showResetTimes} />)}
        {(compact ? limits.slice(0, 1) : limits).map((limit, i) => (
          <LimitBar key={limit.label} limit={limit} tint={i} showReset={preferences.showResetTimes} />
        ))}
      </div>

      <div className="neon-hud-detail-body">
        <div className="neon-hud-models">
          {!compact && <span className="neon-hud-label">MODELS · TOKEN SHARE</span>}
          {models.length === 0 && <p className="neon-hud-empty">No usage yet today.</p>}
          {models.map((m, i) => {
            const share = modelTotal ? Math.round((m.total / modelTotal) * 100) : 0;
            return (
              <div key={m.model} className="neon-hud-model" style={{ '--neon-hud-tint': `${i * 30}%` } as CSSProperties}>
                <span className="neon-hud-row-top">
                  <span className="neon-hud-model-name">{formatModel(m.model)}</span>
                  <span className="neon-hud-mono neon-hud-muted">
                    {compact ? '' : `${formatTokens(m.total)} · `}
                    <span className="neon-hud-model-share">{share}%</span>
                  </span>
                </span>
                <span className="neon-hud-track neon-hud-track-thin">
                  <span className="neon-hud-fill neon-hud-model-fill" style={{ width: `${share}%` }} />
                </span>
              </div>
            );
          })}
        </div>
        {!compact && (
          <dl className="neon-hud-stats">
            <Stat value={String(agent.sessionsToday)} label="SESSIONS" />
            <Stat value={agent.toolCallsToday.toLocaleString()} label="TOOL CALLS" />
            <Stat value={formatCacheHit(agent)} label="CACHE HIT" />
            <Stat value={formatTokens(agent.today.output)} label="OUTPUT TOKENS" />
          </dl>
        )}
      </div>

      {compact ? (
        <footer className="neon-hud-footer neon-hud-mono">
          <span>
            {agent.sessionsToday} SESSION{agent.sessionsToday === 1 ? '' : 'S'}
          </span>
          <span>{formatCacheHit(agent)} CACHE HIT</span>
        </footer>
      ) : (
        <footer className="neon-hud-day">
          <span className="neon-hud-label">
            LAST
            <br />
            24 HRS
          </span>
          <Bars values={agent.hourly} highlightLast={2} label="Tokens per hour, last 24 hours" />
        </footer>
      )}
    </Card>
  );
}

function LimitBar({ limit, tint, showReset }: { limit: LimitWindow; tint: number; showReset: boolean }) {
  const reset = showReset ? formatReset(limit) : undefined;
  return (
    <div className="neon-hud-limit" style={{ '--neon-hud-tint': `${tint * 30}%` } as CSSProperties}>
      <span className="neon-hud-row-top neon-hud-mono neon-hud-muted">
        <span>{limit.label.toUpperCase()}</span>
        <span className="neon-hud-limit-pct">{limit.percentUsed}%</span>
      </span>
      <span className="neon-hud-track neon-hud-track-thick">
        <span className="neon-hud-fill neon-hud-model-fill" style={{ width: `${limit.percentUsed}%` }} />
      </span>
      <span className="neon-hud-reset neon-hud-mono neon-hud-muted">{reset ?? ''}</span>
    </div>
  );
}

/** A total with no allowance: a number, never a bar. */
function Counter({ counter, showReset }: { counter: UsageCounter; showReset: boolean }) {
  const reset = showReset ? formatReset(counter) : undefined;
  return (
    <div className="neon-hud-limit">
      <span className="neon-hud-row-top neon-hud-mono neon-hud-muted">
        <span>{counter.label.toUpperCase()}</span>
        <span className="neon-hud-limit-pct">{formatCounter(counter)}</span>
      </span>
      <span className="neon-hud-reset neon-hud-mono neon-hud-muted">
        {[counter.scope, reset].filter(Boolean).join(' · ')}
      </span>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="neon-hud-stat">
      <dd>{value}</dd>
      <dt>{label}</dt>
    </div>
  );
}

/* ---------- shared pieces ---------- */

function Card({ mode, color, style, children }: { mode: string; color: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={`neon-hud-card neon-hud-${mode}`} style={{ '--neon-hud-edge': color, ...style } as CSSProperties}>
      {children}
    </div>
  );
}

function Bars({ values, highlightLast, label }: { values: number[]; highlightLast: number; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="neon-hud-bars" role="img" aria-label={`${label}: ${values.map(formatTokens).join(', ')}`}>
      {values.map((v, i) => (
        <span
          key={i}
          className={`neon-hud-bar ${i >= values.length - highlightLast ? 'neon-hud-bar-now' : ''}`}
          style={{ height: `${Math.max(6, (v / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

function ChevronIcon() {
  return (
    <svg className="neon-hud-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function BackIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function agentStyle(agent: AgentUsage): CSSProperties {
  const slot = AGENT_SLOTS[agent.id] ?? hash(agent.id) % 4;
  return { '--neon-hud-agent': `var(--tb-agent-${slot})` } as CSSProperties;
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

function rowValue(agent: AgentUsage): string {
  if (agent.status !== 'connected') return '—';
  const limit = agent.limits[0];
  return limit ? `${limit.percentUsed}%` : formatTokens(agent.today.total);
}
