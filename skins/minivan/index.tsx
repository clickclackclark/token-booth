import type { CSSProperties, ReactNode } from 'react';
import type { AgentUsage, DayTotal, LimitWindow, SkinProps, UsageCounter } from '@token-booth/skin-api';
import { formatCacheHit, formatCounter, formatModel, formatReset, formatTokens } from '@token-booth/skin-api';
import './style.css';

const AGENT_SLOTS: Record<string, number> = { 'claude-code': 0, codex: 1, 'grok-build': 2, cursor: 2, copilot: 3 };
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function Minivan(props: SkinProps) {
  const { snapshot, view, agentId } = props;
  if (view === 'details') {
    const agent = snapshot?.agents.find((a) => a.id === agentId);
    if (agent) return <Details {...props} agent={agent} />;
  }
  return <Summary {...props} />;
}

/* ---------- summary (front): the dashboard ---------- */

function Summary({ snapshot, mode, preferences, actions }: SkinProps) {
  const agents = (snapshot?.agents ?? []).slice(0, 4);
  const live = agents.some((a) => a.activity === 'active');
  const compact = mode === 'compact';

  return (
    <Card mode={mode}>
      <Freshener />
      <header className="minivan-header">
        <LiveLamp live={live} />
        {compact ? (
          snapshot && <Counter label="TODAY" value={formatTokens(snapshot.totals.today.total)} unit="TOK" small />
        ) : (
          <span className="minivan-hint">{agents.length > 0 ? 'PRESS ▶ ON A GAUGE FOR DETAILS' : ''}</span>
        )}
      </header>

      {!snapshot && <p className="minivan-empty">Scanning for agents…</p>}
      {snapshot && agents.length === 0 && (
        <p className="minivan-empty">No agent usage found yet. Use Claude Code or Codex once, and it shows up here.</p>
      )}

      {agents.length > 0 && compact && (
        <div className="minivan-presets">
          {agents.map((agent, i) => (
            <PresetRow key={agent.id} agent={agent} preset={i + 1} onOpen={actions.openDetails} />
          ))}
        </div>
      )}

      {agents.length > 0 && !compact && (
        <div className={`minivan-pods minivan-pods-${agents.length}`}>
          {agents.map((agent) => (
            <GaugePod key={agent.id} agent={agent} showReset={preferences.showResetTimes} onOpen={actions.openDetails} />
          ))}
        </div>
      )}

      {snapshot && !compact && (
        <footer className="minivan-console">
          <Counter label="ODOMETER · TODAY" value={formatTokens(snapshot.totals.today.total)} unit="TOKENS" />
          <Trip days={snapshot.totals.daily} total={snapshot.totals.last7Days.total} />
        </footer>
      )}
    </Card>
  );
}

function GaugePod({ agent, showReset, onOpen }: { agent: AgentUsage; showReset: boolean; onOpen(id: string): void }) {
  const limit = agent.limits[0];
  const reset = limit && showReset ? formatReset(limit)?.replace('resets in ', '') : undefined;
  return (
    <button type="button" className="minivan-pod" style={agentStyle(agent)} onClick={() => onOpen(agent.id)} aria-label={`${limitLabel(agent)}, ${formatTokens(agent.today.total)} tokens today. Show details`}>
      <span className="minivan-pod-top">
        <span className="minivan-name">
          <span className="minivan-swatch" />
          {agent.name}
        </span>
        <span className="minivan-cue">▶ PLAY</span>
      </span>
      <Gauge agent={agent} />
      <span className="minivan-pod-foot">
        <span>{formatTokens(agent.today.total)} tok today</span>
        <span>{limit ? [limit.label, reset].filter(Boolean).join(' · ') : counterText(agent, showReset) ?? 'no limit reported'}</span>
      </span>
    </button>
  );
}

/** An analog gauge: 0–100 over a 270° sweep, redline above 80, the % in a VFD window on the face. */
function Gauge({ agent }: { agent: AgentUsage }) {
  const limit = agent.limits[0];
  const pct = limit ? Math.min(100, Math.max(0, limit.percentUsed)) : 0;
  const ticks = Array.from({ length: 21 }, (_, i) => i * 5);
  return (
    <svg className="minivan-gauge" viewBox="0 0 140 140" role="img" aria-label={limitLabel(agent)}>
      <circle cx="70" cy="70" r="67" className="minivan-gauge-trim" />
      <circle cx="70" cy="70" r="63" className="minivan-gauge-face" />
      <path d={arc(80, 100, 55)} className="minivan-gauge-redline" />
      {ticks.map((v) => {
        const major = v % 10 === 0;
        const [x1, y1] = polar(v, 61);
        const [x2, y2] = polar(v, major ? 51 : 56);
        return <line key={v} x1={x1} y1={y1} x2={x2} y2={y2} className={major ? 'minivan-tick-major' : 'minivan-tick-minor'} />;
      })}
      {[0, 20, 40, 60, 80, 100].map((v) => {
        const [x, y] = polar(v, 40);
        return (
          <text key={v} x={x} y={y + 3.5} className="minivan-gauge-num">
            {v}
          </text>
        );
      })}
      <rect x="51" y="101" width="38" height="20" rx="4" className="minivan-gauge-window" />
      <text x="70" y="115.5" className="minivan-gauge-pct">
        {limit ? `${limit.percentUsed}%` : '—'}
      </text>
      <g transform={`rotate(${angle(pct)} 70 70)`}>
        <line x1="70" y1="80" x2="70" y2="40" className="minivan-needle" />
      </g>
      <circle cx="70" cy="70" r="6.5" className="minivan-hub" />
    </svg>
  );
}

function PresetRow({ agent, preset, onOpen }: { agent: AgentUsage; preset: number; onOpen(id: string): void }) {
  const limit = agent.limits[0];
  return (
    <button type="button" className="minivan-preset" style={agentStyle(agent)} onClick={() => onOpen(agent.id)} aria-label={`${limitLabel(agent)}, ${formatTokens(agent.today.total)} tokens today. Show details`}>
      <span className="minivan-preset-key">{preset}</span>
      <span className="minivan-name">
        <span className="minivan-swatch" />
        <span className="minivan-ellipsis">{agent.name}</span>
      </span>
      <span className="minivan-preset-tok">{formatTokens(agent.today.total)}</span>
      {limit ? <Meter pct={limit.percentUsed} thin /> : <span className="minivan-meter-none">{presetCounter(agent) ?? 'NO LIMIT'}</span>}
      <span className="minivan-vfd minivan-preset-vfd">{limit ? `${limit.percentUsed}%` : '—'}</span>
      <span className="minivan-cue minivan-cue-icon" aria-hidden="true">
        ▶
      </span>
    </button>
  );
}

function Trip({ days, total }: { days: DayTotal[]; total: number }) {
  const max = Math.max(1, ...days.map((d) => d.total));
  return (
    <div className="minivan-trip minivan-panel">
      <span className="minivan-label">
        TRIP
        <br />7 DAYS
      </span>
      <div className="minivan-trip-bars" role="img" aria-label={`Tokens per day, last 7 days: ${days.map((d) => formatTokens(d.total)).join(', ')}`}>
        {days.map((d, i) => (
          <span key={d.date} className="minivan-trip-day">
            <span className="minivan-trip-slot">
              <span className={`minivan-trip-bar ${i === days.length - 1 ? 'minivan-trip-bar-now' : ''}`} style={{ height: `${Math.max(6, (d.total / max) * 100)}%` }} />
            </span>
            <span className="minivan-trip-letter" aria-hidden="true">
              {dayLetter(d.date)}
            </span>
          </span>
        ))}
      </div>
      <span className="minivan-trip-total">
        <span className="minivan-label">TOTAL</span>
        <strong>{formatTokens(total)}</strong>
      </span>
    </div>
  );
}

/* ---------- details (back): the VCR deck ---------- */

function Details({ mode, preferences, actions, agent }: SkinProps & { agent: AgentUsage }) {
  const compact = mode === 'compact';
  const models = agent.modelsToday.slice(0, compact ? 2 : 3);
  const modelTotal = agent.modelsToday.reduce((n, m) => n + m.total, 0);
  const limits = agent.limits.slice(0, compact ? 1 : 2);
  const counters = limits.length ? [] : (agent.counters ?? []).slice(0, compact ? 1 : 2);
  const playing = agent.activity === 'active';

  return (
    <Card mode={mode} style={agentStyle(agent)}>
      <Freshener />
      <header className="minivan-header minivan-deck-header">
        <span className="minivan-title">
          <span className="minivan-swatch minivan-swatch-lg" />
          {compact ? <span className="minivan-eyebrow">{agent.name.toUpperCase()}</span> : <h2>{agent.name}</h2>}
          {agent.plan && <span className="minivan-badge">{agent.plan.toUpperCase()}{compact ? '' : ' PLAN'}</span>}
        </span>
        <button type="button" className="minivan-rew" onClick={actions.back} aria-label="Flip card back to all agents">
          <span className="minivan-rew-glyph" aria-hidden="true">
            ◀◀
          </span>
          {compact ? 'ALL' : 'ALL AGENTS'}
        </button>
      </header>

      <div className="minivan-deck minivan-panel">
        <TapeWindow agent={agent} playing={playing} compact={compact} />
        <div className="minivan-deck-readout">
          <span className={`minivan-transport ${playing ? 'minivan-transport-play' : ''}`}>{playing ? '▶ PLAY' : '■ STOP'}</span>
          <Counter label="COUNTER · TODAY" value={formatTokens(agent.today.total)} unit="TOK" />
        </div>
      </div>

      <div className="minivan-limits">
        {limits.length === 0 && counters.length === 0 && (
          <p className="minivan-empty">
            <span className="minivan-vfd">—</span> No plan limits reported by {agent.name}.
          </p>
        )}
        {limits.map((limit, i) => (
          <LimitMeter key={limit.label} limit={limit} tint={i} showReset={preferences.showResetTimes} />
        ))}
        {counters.map((counter) => (
          <CounterReadout key={counter.label} counter={counter} showReset={preferences.showResetTimes} />
        ))}
      </div>

      <div className="minivan-detail-body">
        <div className="minivan-models">
          {!compact && <span className="minivan-label">MODELS · TOKEN SHARE</span>}
          {models.length === 0 && <p className="minivan-empty">No usage yet today.</p>}
          {models.map((m, i) => {
            const share = modelTotal ? Math.round((m.total / modelTotal) * 100) : 0;
            return (
              <div key={m.model} className="minivan-model" style={{ '--minivan-tint': `${i * 30}%` } as CSSProperties}>
                <span className="minivan-row-top">
                  <span className="minivan-model-name minivan-ellipsis">{formatModel(m.model)}</span>
                  <span className="minivan-mono minivan-muted">
                    {compact ? '' : `${formatTokens(m.total)} · `}
                    <span className="minivan-model-share">{share}%</span>
                  </span>
                </span>
                <span className="minivan-track">
                  <span className="minivan-fill" style={{ width: `${share}%` }} />
                </span>
              </div>
            );
          })}
        </div>
        {!compact && (
          <dl className="minivan-lights">
            <Light value={String(agent.sessionsToday)} label="SESSIONS" />
            <Light value={agent.toolCallsToday.toLocaleString()} label="TOOL CALLS" />
            <Light value={formatCacheHit(agent)} label="CACHE HIT" />
            <Light value={formatTokens(agent.today.output)} label="OUTPUT TOK" />
          </dl>
        )}
      </div>

      {compact ? (
        <footer className="minivan-deck-foot">
          <span>
            {agent.sessionsToday} SESSION{agent.sessionsToday === 1 ? '' : 'S'}
          </span>
          <span>{agent.toolCallsToday.toLocaleString()} TOOL CALLS</span>
          <span>{formatCacheHit(agent)} CACHE HIT</span>
        </footer>
      ) : (
        <footer className="minivan-day">
          <span className="minivan-label">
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

/** A smoked tape window with two reels. The take-up reel holds more tape as the first limit fills. */
function TapeWindow({ agent, playing, compact }: { agent: AgentUsage; playing: boolean; compact: boolean }) {
  const used = agent.limits[0] ? Math.min(100, Math.max(0, agent.limits[0].percentUsed)) / 100 : 0.5;
  const left = 13 + (1 - used) * 10;
  const right = 13 + used * 10;
  return (
    <svg className="minivan-tape" viewBox="0 0 180 72" aria-hidden="true">
      <rect x="1" y="1" width="178" height="70" rx="8" className="minivan-tape-shell" />
      <rect x="22" y="8" width="136" height="56" rx="6" className="minivan-tape-window" />
      <circle cx="56" cy="36" r={left} className="minivan-tape-pack" />
      <circle cx="124" cy="36" r={right} className="minivan-tape-pack" />
      <line x1={56} y1={36 + left} x2={124} y2={36 + right} className="minivan-tape-ribbon" />
      <Reel cx={56} spin={playing} />
      <Reel cx={124} spin={playing} />
      {!compact && (
        <text x="90" y="68" className="minivan-tape-label">
          BE KIND · REWIND
        </text>
      )}
    </svg>
  );
}

function Reel({ cx, spin }: { cx: number; spin: boolean }) {
  return (
    <g className={`minivan-reel ${spin ? 'minivan-reel-spin' : ''}`}>
      <circle cx={cx} cy="36" r="10" className="minivan-reel-hub" />
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <line key={deg} x1={cx} y1="36" x2={cx} y2="27" transform={`rotate(${deg} ${cx} 36)`} className="minivan-reel-spoke" />
      ))}
      <circle cx={cx} cy="36" r="3" className="minivan-reel-axle" />
    </g>
  );
}

function LimitMeter({ limit, tint, showReset }: { limit: LimitWindow; tint: number; showReset: boolean }) {
  const reset = showReset ? formatReset(limit) : undefined;
  return (
    <div className="minivan-limit" style={{ '--minivan-tint': `${tint * 30}%` } as CSSProperties}>
      <span className="minivan-row-top minivan-mono minivan-muted">
        <span>{limit.label.toUpperCase()}</span>
        <span className="minivan-vfd minivan-limit-pct">{limit.percentUsed}%</span>
      </span>
      <Meter pct={limit.percentUsed} />
      <span className="minivan-reset">{reset ?? ''}</span>
    </div>
  );
}

/** A total with no allowance: a VFD number, never a meter. */
function CounterReadout({ counter, showReset }: { counter: UsageCounter; showReset: boolean }) {
  const reset = showReset ? formatReset(counter) : undefined;
  return (
    <div className="minivan-limit">
      <span className="minivan-row-top minivan-mono minivan-muted">
        <span>{counter.label.toUpperCase()}</span>
        <span className="minivan-vfd minivan-limit-pct">{formatCounter(counter)}</span>
      </span>
      <span className="minivan-reset">{[counter.scope, reset].filter(Boolean).join(' · ')}</span>
    </div>
  );
}

/** A bar with a redline zone above 80%. */
function Meter({ pct, thin }: { pct: number; thin?: boolean }) {
  return (
    <span className={`minivan-meter ${thin ? 'minivan-meter-thin' : ''}`}>
      <span className="minivan-meter-red" />
      <span className="minivan-meter-fill" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </span>
  );
}

function Light({ value, label }: { value: string; label: string }) {
  return (
    <div className="minivan-light">
      <dd>{value}</dd>
      <dt>
        <span className="minivan-lamp" aria-hidden="true" />
        {label}
      </dt>
    </div>
  );
}

/* ---------- shared pieces ---------- */

function Card({ mode, style, children }: { mode: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={`minivan-card minivan-${mode}`} style={style}>
      {children}
    </div>
  );
}

function LiveLamp({ live }: { live: boolean }) {
  return (
    <span className="minivan-eyebrow">
      <span className={`minivan-dot ${live ? 'minivan-dot-live' : ''}`} aria-hidden="true" />
      {live ? 'LIVE · ENGINE ON' : 'IDLE · PARKED'}
    </span>
  );
}

function Counter({ label, value, unit, small }: { label: string; value: string; unit: string; small?: boolean }) {
  return (
    <span className={`minivan-counter ${small ? 'minivan-counter-small' : ''}`}>
      <span className="minivan-label">{label}</span>
      <span className="minivan-vfd minivan-counter-window">
        <strong>{value}</strong>
        <span className="minivan-counter-unit">{unit}</span>
      </span>
    </span>
  );
}

function Bars({ values, highlightLast, label }: { values: number[]; highlightLast: number; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="minivan-bars" role="img" aria-label={`${label}: ${values.map(formatTokens).join(', ')}`}>
      {values.map((v, i) => (
        <span key={i} className={`minivan-bar ${i >= values.length - highlightLast ? 'minivan-bar-now' : ''}`} style={{ height: `${Math.max(6, (v / max) * 100)}%` }} />
      ))}
    </div>
  );
}

/** A generic hanging pine air freshener. Purely decorative. */
function Freshener() {
  return (
    <span className="minivan-freshener" aria-hidden="true">
      <svg width="22" height="50" viewBox="0 0 22 50">
        <line x1="11" y1="0" x2="11" y2="10" className="minivan-freshener-string" />
        <path d="M11 9 L17 18 H14 L19 27 H15 L21 37 H1 L7 27 H3 L8 18 H5 Z" className="minivan-freshener-tree" />
        <rect x="9" y="37" width="4" height="6" rx="1" className="minivan-freshener-tree" />
      </svg>
    </span>
  );
}

/** "0.1 credits this month · 16d" for an agent with a counter and no limit. */
function counterText(agent: AgentUsage, showReset: boolean): string | undefined {
  const counter = agent.counters?.[0];
  if (!counter) return undefined;
  const reset = showReset ? formatReset(counter)?.replace('resets in ', '') : undefined;
  return [`${formatCounter(counter)} ${counter.label.toLowerCase()}`, reset].filter(Boolean).join(' · ');
}

function presetCounter(agent: AgentUsage): string | undefined {
  const counter = agent.counters?.[0];
  return counter && `${formatCounter(counter)} ${counter.label.split(' ')[0].toUpperCase()}`;
}

function limitLabel(agent: AgentUsage): string {
  const limit = agent.limits[0];
  return limit ? `${agent.name} ${limit.percentUsed}% of ${limit.label} limit` : `${agent.name}: no limit reported`;
}

/** Degrees clockwise from 12 o'clock for a 0–100 value on a 270° sweep. */
function angle(value: number): number {
  return -135 + value * 2.7;
}

function polar(value: number, r: number): [number, number] {
  const rad = (angle(value) * Math.PI) / 180;
  return [70 + r * Math.sin(rad), 70 - r * Math.cos(rad)];
}

function arc(from: number, to: number, r: number): string {
  const [x1, y1] = polar(from, r);
  const [x2, y2] = polar(to, r);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
}

function dayLetter(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return DAY_LETTERS[new Date(y, m - 1, d).getDay()] ?? '';
}

function agentStyle(agent: AgentUsage): CSSProperties {
  const slot = AGENT_SLOTS[agent.id] ?? hash(agent.id) % 4;
  return { '--minivan-agent': `var(--tb-agent-${slot})` } as CSSProperties;
}

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}
