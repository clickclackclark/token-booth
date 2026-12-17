import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { AgentUsage, LimitWindow, SkinProps, UsageCounter, UsageSnapshot } from '@token-booth/skin-api';
import { formatCacheHit, formatCounter, formatModel, formatReset, formatTokens } from '@token-booth/skin-api';
import './style.css';

const AGENT_SLOTS: Record<string, number> = { 'claude-code': 0, codex: 1, 'grok-build': 2, cursor: 2, copilot: 3 };
/** Percent used at which a fuel gauge's low-fuel lamp lights. */
const LOW_FUEL = 80;

export default function Minivan(props: SkinProps) {
  const { snapshot, view, agentId, mode } = props;
  if (view === 'details') {
    const agent = snapshot?.agents.find((a) => a.id === agentId);
    if (agent) return <Console {...props} agent={agent} />;
  }
  return mode === 'compact' ? <Radio {...props} /> : <Cluster {...props} />;
}

/* ---------- expanded summary: one instrument cluster under one hood ---------- */

function Cluster({ snapshot, preferences, actions }: SkinProps) {
  const agents = (snapshot?.agents ?? []).slice(0, 4);
  const stacked = agents.length > 2;
  const left = stacked ? agents.slice(0, 2) : agents.slice(0, 1);
  const right = stacked ? agents.slice(2) : agents.slice(1);
  const hourly = snapshot?.totals.hourly ?? [];
  const thisHour = hourly[hourly.length - 1] ?? 0;

  return (
    <div className={`minivan-card minivan-expanded minivan-cluster ${stacked ? 'minivan-cluster-stacked' : ''}`}>
      <Hood stacked={stacked} />
      <Freshener />
      <Speedometer value={thisHour} max={niceMax(Math.max(thisHour, ...hourly))} />
      <div className="minivan-bay minivan-bay-left">
        {left.map((agent) => (
          <FuelPod key={agent.id} agent={agent} side="left" small={stacked} showReset={preferences.showResetTimes} onOpen={actions.openDetails} />
        ))}
        {agents.length === 0 && <BlankPod note={snapshot ? 'No agent usage found yet.' : 'Scanning for agents…'} />}
      </div>
      <div className="minivan-bay minivan-bay-right">
        {right.map((agent) => (
          <FuelPod key={agent.id} agent={agent} side="right" small={stacked} showReset={preferences.showResetTimes} onOpen={actions.openDetails} />
        ))}
        {agents.length === 0 && <BlankPod note={snapshot ? 'Use Claude Code or Codex once, and it shows up here.' : ''} />}
        {agents.length === 1 && <BlankPod note="" />}
      </div>
      <div className="minivan-lcd-row">
        <MessageCenter snapshot={snapshot} agents={agents} />
        <Odometer snapshot={snapshot} />
      </div>
    </div>
  );
}

/** The charcoal hood with its three scallops, the black lens inside it and a faint diagonal glare. */
function Hood({ stacked }: { stacked: boolean }) {
  const id = `minivan-hood-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const side = stacked ? 30 : 62;
  const top = stacked ? 16 : 20;
  const lens = hoodPath(side, top, 11);
  return (
    <svg className="minivan-hood" viewBox="0 0 640 420" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-shell`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#45433f" />
          <stop offset="0.35" stopColor="#2c2b28" />
          <stop offset="1" stopColor="#201f1d" />
        </linearGradient>
        <radialGradient id={`${id}-lens`} cx="0.5" cy="0.45" r="0.7">
          <stop offset="0" stopColor="#1a1a19" />
          <stop offset="1" stopColor="#0a0a0a" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <path d={lens} />
        </clipPath>
      </defs>
      <path d={hoodPath(side, top, 0)} fill={`url(#${id}-shell)`} className="minivan-hood-shell" />
      <path d={lens} fill={`url(#${id}-lens)`} className="minivan-hood-lens" />
      <g clipPath={`url(#${id}-clip)`}>
        <path d={lens} className="minivan-hood-lens-lip" />
        <path d="M 236 0 L 330 0 L 150 420 L 56 420 Z" className="minivan-hood-glare" />
        <path d="M 352 0 L 374 0 L 194 420 L 172 420 Z" className="minivan-hood-glare" />
      </g>
    </svg>
  );
}

function hoodPath(side: number, top: number, d: number): string {
  const L = 12 + d;
  const R = 628 - d;
  const B = 408 - d;
  const r = 24 - d;
  const s = side + d;
  const c = top + d;
  return [
    `M ${L} ${B - r}`,
    `L ${L} ${s + 64}`,
    `C ${L} ${s + 18} ${L + 46} ${s} 112 ${s}`,
    `C 168 ${s} 194 ${s + 12} 208 ${s + 30}`,
    `C 236 ${c + 12} 272 ${c} 320 ${c}`,
    `C 368 ${c} 404 ${c + 12} 432 ${s + 30}`,
    `C 446 ${s + 12} 472 ${s} 528 ${s}`,
    `C ${R - 46} ${s} ${R} ${s + 18} ${R} ${s + 64}`,
    `L ${R} ${B - r}`,
    `Q ${R} ${B} ${R - r} ${B}`,
    `L ${L + r} ${B}`,
    `Q ${L} ${B} ${L} ${B - r}`,
    'Z',
  ].join(' ');
}

/** Centre pod: tokens this hour across every agent, on a round-number scale above the 24-hour peak. */
function Speedometer({ value, max }: { value: number; max: number }) {
  const sweep = (v: number) => -125 + (Math.min(max, Math.max(0, v)) / max) * 250;
  const ticks = Array.from({ length: 21 }, (_, i) => i);
  const { digits, unit } = splitUnit(formatTokens(value));
  return (
    <div className="minivan-speedo" role="img" aria-label={`Tokens this hour, all agents: ${formatTokens(value)}, on a scale to ${formatTokens(max)}`}>
      <svg viewBox="0 0 240 240" aria-hidden="true">
        <circle cx="120" cy="120" r="119" className="minivan-bezel" />
        <circle cx="120" cy="120" r="115" className="minivan-bezel-shadow" />
        <circle cx="120" cy="120" r="111" className="minivan-face-disc" />
        {ticks.map((i) => {
          const a = -125 + i * 12.5;
          const len = i % 4 === 0 ? 12 : i % 2 === 0 ? 8 : 5;
          const [x1, y1] = polar(120, a, 106);
          const [x2, y2] = polar(120, a, 106 - len);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={i % 4 === 0 ? 'minivan-tick-major' : 'minivan-tick'} />;
        })}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const [x, y] = polar(120, -125 + i * 50, 78);
          return (
            <text key={i} x={x} y={y + 6} className="minivan-dial-num">
              {formatTokens((max / 5) * i)}
            </text>
          );
        })}
        <text x="120" y="86" className="minivan-dial-unit">
          TOK/H
        </text>
        <rect x="80" y="150" width="80" height="28" rx="3" className="minivan-lcd-window" />
        <SegGlyphs text={digits} cells={4} x={86} y={155} height={18} className="minivan-teal" />
        <text x="152" y="174" className="minivan-lcd-unit minivan-teal-fill">
          {unit}
        </text>
        <g transform={`rotate(${sweep(value)} 120 120)`} className="minivan-needle-group">
          <path d="M 117.5 136 L 119.2 26 L 120.8 26 L 122.5 136 Z" className="minivan-needle-light" />
        </g>
        <circle cx="120" cy="120" r="11" className="minivan-hub" />
        <circle cx="120" cy="120" r="4" className="minivan-hub-cap" />
      </svg>
    </div>
  );
}

/** An unlit pod for the empty states, with the message printed under it. */
function BlankPod({ note }: { note: string }) {
  return (
    <div className="minivan-blankpod">
      <svg className="minivan-pod-face" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="59" className="minivan-bezel" />
        <circle cx="60" cy="60" r="56" className="minivan-bezel-shadow" />
        <circle cx="60" cy="60" r="53" className="minivan-face-disc" />
        <Quiet lines={[]} />
      </svg>
      {note && <p className="minivan-hood-note">{note}</p>}
    </div>
  );
}

function FuelPod({ agent, side, small, showReset, onOpen }: { agent: AgentUsage; side: 'left' | 'right'; small: boolean; showReset: boolean; onOpen(id: string): void }) {
  const limit = agent.limits[0];
  const reset = limit && showReset && agent.status === 'connected' ? shortReset(limit) : undefined;
  return (
    <button type="button" className={`minivan-pod minivan-pod-${side} ${small ? 'minivan-pod-small' : ''}`} style={agentStyle(agent)} onClick={() => onOpen(agent.id)} aria-label={podLabel(agent, showReset)}>
      <PodFace agent={agent} showReset={showReset} />
      <span className="minivan-pod-info" aria-hidden="true">
        <PodName name={agent.name} />
        <span className="minivan-pod-sub">
          <Prndl active={agent.activity === 'active'} />
          {reset && <span className="minivan-pod-reset">{reset}</span>}
        </span>
      </span>
    </button>
  );
}

/** The swatch is glued to the first word and the chevron to the last, so neither is left alone when the name wraps. */
function PodName({ name }: { name: string }) {
  const words = name.split(' ');
  const first = words.shift() ?? '';
  const last = words.pop();
  const swatch = <span className="minivan-swatch" />;
  const chev = <span className="minivan-chev">›</span>;
  return (
    <span className="minivan-pod-name">
      <span className="minivan-nowrap">
        {swatch}
        {first}
        {last === undefined && chev}
      </span>
      {words.length > 0 && ` ${words.join(' ')}`}
      {last !== undefined && (
        <>
          {' '}
          <span className="minivan-nowrap">
            {last}
            {chev}
          </span>
        </>
      )}
    </span>
  );
}

/** One black round face. Fuel (E–F) for a limit; a counter LCD, or a quiet "—", for everything else. */
function PodFace({ agent, showReset }: { agent: AgentUsage; showReset: boolean }) {
  const limit = agent.limits[0];
  const counter = limit ? undefined : agent.counters?.[0];
  const offline = agent.status !== 'connected';
  return (
    <svg className="minivan-pod-face" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="59" className="minivan-bezel" />
      <circle cx="60" cy="60" r="56" className="minivan-bezel-shadow" />
      <circle cx="60" cy="60" r="53" className="minivan-face-disc" />
      {offline ? (
        <Quiet lines={wrap(agent.note ?? agent.status.replace('-', ' '), 16, 2)} />
      ) : limit ? (
        <FuelDial limit={limit} />
      ) : counter ? (
        <CounterDial counter={counter} showReset={showReset} />
      ) : (
        <Quiet lines={['NO LIMIT']} />
      )}
    </svg>
  );
}

function FuelDial({ limit }: { limit: LimitWindow }) {
  const used = clampPct(limit.percentUsed);
  const level = 100 - used;
  const low = used >= LOW_FUEL;
  const at = (v: number) => -90 + v * 1.8;
  return (
    <g>
      <path d={arcPath(60, at(0), at(20), 47)} className="minivan-red-zone" />
      {[0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100].map((v) => {
        const major = v % 50 === 0;
        const [x1, y1] = polar(60, at(v), 49);
        const [x2, y2] = polar(60, at(v), major ? 40 : 44);
        return <line key={v} x1={x1} y1={y1} x2={x2} y2={y2} className={v <= 20 ? 'minivan-tick-red' : major ? 'minivan-tick-major' : 'minivan-tick'} />;
      })}
      <text x="17" y="74" className="minivan-dial-letter">
        E
      </text>
      <text x="103" y="74" className="minivan-dial-letter">
        F
      </text>
      <text x="40" y="88" className="minivan-dial-label">
        {shortLabel(limit.label)}
      </text>
      <PumpLamp x={74} y={79} lit={low} />
      {low && (
        <text x="96" y="88" className="minivan-dial-low">
          LOW
        </text>
      )}
      <text x="60" y="105" className="minivan-dial-value">
        {level}%<tspan className="minivan-dial-value-unit"> LEFT</tspan>
      </text>
      <g transform={`rotate(${at(level)} 60 60)`}>
        <path d="M 58.4 66 L 59.4 16 L 60.6 16 L 61.6 66 Z" className="minivan-needle-agent" />
      </g>
      <circle cx="60" cy="60" r="7" className="minivan-hub" />
    </g>
  );
}

/** A counter has no allowance, so it gets a number in a small LCD, never a needle or a level. */
function CounterDial({ counter, showReset }: { counter: UsageCounter; showReset: boolean }) {
  const reset = showReset ? formatReset(counter)?.replace('resets in ', '') : undefined;
  return (
    <g>
      <text x="60" y="38" className="minivan-dial-label">
        {truncate(counter.label.toUpperCase(), 14)}
      </text>
      <rect x="24" y="46" width="72" height="28" rx="3" className="minivan-lcd-window" />
      <SegGlyphs text={segText(formatCounter(counter))} cells={5} x={29} y={51} height={18} className="minivan-teal" />
      {counter.scope && (
        <text x="60" y="88" className="minivan-dial-small">
          {truncate(counter.scope.toUpperCase(), 16)}
        </text>
      )}
      {reset && (
        <text x="60" y="100" className="minivan-dial-small">
          {reset.toUpperCase()}
        </text>
      )}
    </g>
  );
}

function Quiet({ lines }: { lines: string[] }) {
  return (
    <g>
      <text x="60" y="62" className="minivan-dial-dash">
        —
      </text>
      {lines.map((line, i) => (
        <text key={i} x="60" y={80 + i * 11} className="minivan-dial-small">
          {line.toUpperCase()}
        </text>
      ))}
    </g>
  );
}

/** A generic fuel-pump tell-tale. Lit amber when the tank is low; the word LOW sits beside it. */
function PumpLamp({ x, y, lit }: { x: number; y: number; lit: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} className={lit ? 'minivan-lamp-lit-amber' : 'minivan-lamp-off'}>
      <rect x="0" y="0" width="7" height="11" rx="1" className="minivan-icon-fill" />
      <rect x="1.4" y="1.6" width="4.2" height="3" className="minivan-icon-cut" />
      <path d="M 7 3 L 9.5 5 L 9.5 9.5 L 11 9.5 L 11 4" className="minivan-icon-line" />
    </g>
  );
}

/** P R N D: D lights while the agent is working, P while it is parked. */
function Prndl({ active }: { active: boolean }) {
  const lit = active ? 'D' : 'P';
  return (
    <span className="minivan-prndl">
      {['P', 'R', 'N', 'D'].map((g) => (
        <span key={g} className={g === lit ? 'minivan-gear minivan-gear-lit' : 'minivan-gear'}>
          {g}
        </span>
      ))}
    </span>
  );
}

/** Amber message centre: the one most urgent line, from real data only. */
function MessageCenter({ snapshot, agents }: { snapshot: UsageSnapshot | null; agents: AgentUsage[] }) {
  const low = agents.filter((a) => a.limits[0] && a.limits[0].percentUsed >= LOW_FUEL);
  let line: string;
  if (!snapshot) line = 'SCANNING…';
  else if (agents.length === 0) line = 'NO AGENTS FOUND';
  else if (low.length) line = `LOW FUEL ${low[0].name.toUpperCase()}${low.length > 1 ? ` +${low.length - 1}` : ''}`;
  else line = `${agents.length} AGENT${agents.length === 1 ? '' : 'S'} · ${agents.filter((a) => a.activity === 'active').length} IN DRIVE`;
  return (
    <div className="minivan-msg">
      <svg className="minivan-msg-lamp" viewBox="0 0 12 12" aria-hidden="true">
        <PumpLamp x={0.5} y={0.5} lit={low.length > 0} />
      </svg>
      <span className="minivan-ellipsis">{line}</span>
    </div>
  );
}

/** Teal odometer: today's tokens across every agent, and a 7-day trip reading. */
function Odometer({ snapshot }: { snapshot: UsageSnapshot | null }) {
  const today = snapshot ? splitUnit(formatTokens(snapshot.totals.today.total)) : { digits: '--', unit: '' };
  return (
    <div className="minivan-odo">
      <span className="minivan-odo-tag" aria-hidden="true">
        TODAY
      </span>
      <Segments text={today.digits} cells={4} height={24} label={snapshot ? `${formatTokens(snapshot.totals.today.total)} tokens today` : 'No reading yet'} />
      <span className="minivan-odo-unit" aria-hidden="true">
        {today.unit}
        <small>TOK</small>
      </span>
      {snapshot && (
        <span className="minivan-odo-trip">
          <span aria-hidden="true">TRIP 7D</span>
          <span className="minivan-sr">Last 7 days:</span> {formatTokens(snapshot.totals.last7Days.total)}
        </span>
      )}
    </div>
  );
}

/* ---------- compact summary: the radio head unit ---------- */

function Radio({ snapshot, actions }: SkinProps) {
  const agents = (snapshot?.agents ?? []).slice(0, 4);
  const today = snapshot ? splitUnit(formatTokens(snapshot.totals.today.total)) : { digits: '--', unit: '' };
  return (
    <div className="minivan-card minivan-compact minivan-radio">
      <Freshener />
      <div className="minivan-faceplate">
        <div className="minivan-radio-top">
          <Knob label="PWR" />
          <div className="minivan-radio-vfd">
            <span className="minivan-vfd-tag" aria-hidden="true">
              TODAY
            </span>
            <Segments text={today.digits} cells={4} height={26} label={snapshot ? `${formatTokens(snapshot.totals.today.total)} tokens today` : 'No reading yet'} />
            <span className="minivan-vfd-unit" aria-hidden="true">
              {today.unit}
              <small>TOK</small>
            </span>
          </div>
        </div>
        {agents.length > 0 && (
          <div className={`minivan-presets minivan-presets-${agents.length}`}>
            {agents.map((agent, i) => (
              <PresetKey key={agent.id} agent={agent} preset={i + 1} onOpen={actions.openDetails} />
            ))}
          </div>
        )}
        {!snapshot && <p className="minivan-plate-note">Scanning for agents…</p>}
        {snapshot && agents.length === 0 && (
          <p className="minivan-plate-note">No agent usage found yet. Use Claude Code or Codex once, and it shows up here.</p>
        )}
      </div>
    </div>
  );
}

function Knob({ label }: { label: string }) {
  return (
    <span className="minivan-knob-wrap" aria-hidden="true">
      <span className="minivan-knob">
        <span className="minivan-knob-cap" />
      </span>
      <span className="minivan-knob-label">{label}</span>
    </span>
  );
}

function PresetKey({ agent, preset, onOpen }: { agent: AgentUsage; preset: number; onOpen(id: string): void }) {
  const limit = agent.limits[0];
  const counter = limit ? undefined : agent.counters?.[0];
  const offline = agent.status !== 'connected';
  const low = !!limit && limit.percentUsed >= LOW_FUEL;
  let readout: ReactNode = <span className="minivan-key-dash">—</span>;
  if (!offline && limit) {
    readout = (
      <>
        <SegGlyphsHtml text={String(100 - clampPct(limit.percentUsed))} cells={3} height={17} className={low ? 'minivan-amber' : 'minivan-teal'} />
        <span className="minivan-key-unit">% LEFT</span>
        {low && <span className="minivan-key-low">LOW</span>}
      </>
    );
  } else if (!offline && counter) {
    readout = (
      <>
        <SegGlyphsHtml text={segText(formatCounter(counter))} cells={3} height={17} className="minivan-teal" />
        <span className="minivan-key-unit">{counter.label.split(' ')[0].toUpperCase()}</span>
      </>
    );
  }
  return (
    <button type="button" className="minivan-key minivan-key-btn minivan-preset" style={agentStyle(agent)} onClick={() => onOpen(agent.id)} aria-label={presetLabel(agent)}>
      <span className="minivan-key-head" aria-hidden="true">
        <span className="minivan-key-num">{preset}</span>
        <span className="minivan-swatch" />
        <span className="minivan-ellipsis">{agent.name}</span>
      </span>
      <span className="minivan-key-lcd" aria-hidden="true">
        {readout}
      </span>
    </button>
  );
}

/* ---------- details (back): the overhead console and its drop-down screen ---------- */

function Console({ mode, preferences, actions, agent }: SkinProps & { agent: AgentUsage }) {
  const compact = mode === 'compact';
  const showReset = preferences.showResetTimes;
  const offline = agent.status !== 'connected';
  const limits = offline ? [] : agent.limits.slice(0, compact ? 1 : 2);
  const counters = offline || limits.length ? [] : (agent.counters ?? []).slice(0, compact ? 1 : 2);
  const today = splitUnit(formatTokens(agent.today.total));

  return (
    <div className={`minivan-card minivan-${mode} minivan-console`} style={agentStyle(agent)}>
      <div className="minivan-headliner">
        {!compact && <Grille />}
        <div className="minivan-strip">
          <button type="button" className="minivan-key minivan-key-btn minivan-back" onClick={actions.back} aria-label="Flip card back to all agents">
            <span aria-hidden="true">◀◀</span> {compact ? 'ALL' : 'ALL AGENTS'}
          </button>
          <div className="minivan-strip-vfd">
            <span className="minivan-strip-name">
              <span className="minivan-swatch" />
              <span className="minivan-ellipsis">{agent.name.toUpperCase()}</span>
            </span>
            <Segments text={today.digits} cells={4} height={20} label={`${formatTokens(agent.today.total)} tokens today`} />
            <span className="minivan-vfd-unit" aria-hidden="true">
              {today.unit}
              <small>TOK</small>
            </span>
          </div>
          {agent.plan && <span className="minivan-key minivan-plan">{agent.plan.toUpperCase()}</span>}
          {!compact && (
            <span className="minivan-strip-blanks" aria-hidden="true">
              <span className="minivan-key minivan-blank" />
              <span className="minivan-key minivan-blank" />
            </span>
          )}
        </div>
      </div>
      <Freshener />
      <div className="minivan-cloth">
        <span className="minivan-hinge minivan-hinge-l" aria-hidden="true" />
        <span className="minivan-hinge minivan-hinge-r" aria-hidden="true" />
        <div className="minivan-screen">
          <div className="minivan-panel">
            <div className="minivan-panel-top">
              <div className="minivan-gauges">
                {limits.map((limit, i) => (
                  <ScreenGauge key={limit.label} limit={limit} kind={i === 0 ? 'fuel' : 'temp'} showReset={showReset} agent={agent} />
                ))}
                {counters.map((counter) => (
                  <CounterReadout key={counter.label} counter={counter} showReset={showReset} />
                ))}
                {limits.length === 0 && counters.length === 0 && (
                  <p className="minivan-panel-note">
                    <span className="minivan-panel-dash">—</span>
                    {offline ? agent.note ?? `${agent.name} has no usage to read.` : `No plan limits reported by ${agent.name}.`}
                  </p>
                )}
              </div>
              {compact ? <HourStrip values={agent.hourly} /> : <Models agent={agent} />}
            </div>
            <Lamps agent={agent} />
            {!compact && <HourStrip values={agent.hourly} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function Grille() {
  const dots: [number, number][] = [];
  for (let y = -44; y <= 44; y += 6) {
    for (let x = -44; x <= 44; x += 6) if (x * x + y * y <= 42 * 42) dots.push([x, y]);
  }
  return (
    <svg className="minivan-grille" viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="49" className="minivan-grille-rim" />
      <circle r="45" className="minivan-grille-mesh" />
      {dots.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r="1.5" className="minivan-grille-dot" />
      ))}
    </svg>
  );
}

function ScreenGauge({ limit, kind, showReset, agent }: { limit: LimitWindow; kind: 'fuel' | 'temp'; showReset: boolean; agent: AgentUsage }) {
  const used = clampPct(limit.percentUsed);
  const reset = showReset ? formatReset(limit) : undefined;
  const label = kind === 'fuel' ? `${agent.name}: ${100 - used}% of ${limit.label} limit left` : `${agent.name}: ${used}% of ${limit.label} limit used`;
  return (
    <div className="minivan-sgauge">
      <svg className="minivan-sgauge-face" viewBox="0 0 120 120" role="img" aria-label={reset ? `${label}, ${reset}` : label}>
        <circle cx="60" cy="60" r="59" className="minivan-bezel" />
        <circle cx="60" cy="60" r="56" className="minivan-bezel-shadow" />
        <circle cx="60" cy="60" r="53" className="minivan-face-disc" />
        {kind === 'fuel' ? <FuelDial limit={limit} /> : <TempDial used={used} />}
      </svg>
      <span className="minivan-sgauge-label minivan-ellipsis">{limit.label}</span>
      {reset && <span className="minivan-sgauge-reset minivan-ellipsis">{reset}</span>}
    </div>
  );
}

/** The second limit as a temperature gauge: C to H, red zone near H. The needle shows the share used. */
function TempDial({ used }: { used: number }) {
  const at = (v: number) => -90 + v * 1.8;
  const hot = used >= LOW_FUEL;
  return (
    <g>
      <path d={arcPath(60, at(80), at(100), 47)} className="minivan-red-zone" />
      {[0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100].map((v) => {
        const major = v % 50 === 0;
        const [x1, y1] = polar(60, at(v), 49);
        const [x2, y2] = polar(60, at(v), major ? 40 : 44);
        return <line key={v} x1={x1} y1={y1} x2={x2} y2={y2} className={v >= 80 ? 'minivan-tick-red' : major ? 'minivan-tick-major' : 'minivan-tick'} />;
      })}
      <text x="17" y="74" className="minivan-dial-letter">
        C
      </text>
      <text x="103" y="74" className="minivan-dial-letter">
        H
      </text>
      <g transform="translate(55 77)" className={hot ? 'minivan-lamp-lit-red' : 'minivan-lamp-off'}>
        <rect x="3.6" y="0" width="2.8" height="9" rx="1.4" className="minivan-icon-fill" />
        <circle cx="5" cy="10" r="2.6" className="minivan-icon-fill" />
        <path d="M 0 13.5 Q 2.5 12 5 13.5 T 10 13.5" className="minivan-icon-line" />
      </g>
      <text x="60" y="105" className="minivan-dial-value">
        {used}%<tspan className="minivan-dial-value-unit"> USED</tspan>
      </text>
      <g transform={`rotate(${at(used)} 60 60)`}>
        <path d="M 58.4 66 L 59.4 16 L 60.6 16 L 61.6 66 Z" className="minivan-needle-agent" />
      </g>
      <circle cx="60" cy="60" r="7" className="minivan-hub" />
    </g>
  );
}

/** A total with no allowance: a number in segment digits, never a gauge. */
function CounterReadout({ counter, showReset }: { counter: UsageCounter; showReset: boolean }) {
  const reset = showReset ? formatReset(counter) : undefined;
  return (
    <div className="minivan-counter">
      <span className="minivan-counter-label minivan-ellipsis">{counter.label}</span>
      <span className="minivan-counter-window">
        <Segments text={segText(formatCounter(counter))} cells={5} height={24} label={`${counter.label}: ${formatCounter(counter)}`} />
      </span>
      {counter.scope && <span className="minivan-counter-sub minivan-ellipsis">{counter.scope}</span>}
      {reset && <span className="minivan-counter-sub minivan-ellipsis">{reset}</span>}
    </div>
  );
}

function Models({ agent }: { agent: AgentUsage }) {
  const models = agent.modelsToday.slice(0, 3);
  const total = agent.modelsToday.reduce((n, m) => n + m.total, 0);
  return (
    <div className="minivan-models">
      <span className="minivan-panel-tag">MODELS</span>
      {models.length === 0 && <span className="minivan-panel-quiet">No usage yet today.</span>}
      {models.map((m) => {
        const share = total ? Math.round((m.total / total) * 100) : 0;
        return (
          <div key={m.model} className="minivan-model">
            <span className="minivan-model-top">
              <span className="minivan-ellipsis">{formatModel(m.model)}</span>
              <span className="minivan-model-num">
                {formatTokens(m.total)} <b>{share}%</b>
              </span>
            </span>
            <BlockBar share={share} />
          </div>
        );
      })}
    </div>
  );
}

/** An LCD bar graph of 20 blocks; unlit blocks stay faintly visible like a real display. */
function BlockBar({ share }: { share: number }) {
  const lit = Math.round(share / 5);
  return (
    <span className="minivan-blocks" aria-hidden="true">
      {Array.from({ length: 20 }, (_, i) => (
        <span key={i} className={i < lit ? 'minivan-block minivan-block-on' : 'minivan-block'} />
      ))}
    </span>
  );
}

/** One boxless row of dash tell-tales with their readings beside them. Only the activity lamp lights, while the agent works. */
function Lamps({ agent }: { agent: AgentUsage }) {
  const active = agent.activity === 'active';
  return (
    <dl className="minivan-telltales">
      <Lamp icon="seat" lit={active} value={String(agent.sessionsToday)} label="SESSIONS" status={active ? 'ACTIVE' : undefined} />
      <Lamp icon="wrench" value={agent.toolCallsToday.toLocaleString('en-US')} label="TOOL CALLS" />
      <Lamp icon="recirc" value={formatCacheHit(agent)} label="CACHE HIT" />
      <Lamp icon="exhaust" value={formatTokens(agent.today.output)} label="OUTPUT" />
    </dl>
  );
}

const LAMP_ICONS: Record<string, ReactNode> = {
  seat: (
    <>
      <path d="M 6 2.5 Q 9 2 9.5 5 L 10.5 12 L 16 12.5 Q 17.5 13 17 15 L 16.5 17.5 L 8 17.5 Q 6 17.5 5.8 15.5 L 4.5 5 Q 4.3 3 6 2.5 Z" className="minivan-icon-fill" />
    </>
  ),
  wrench: (
    <path d="M 14.5 2.5 A 4.5 4.5 0 0 0 10.4 8.4 L 3 15.8 A 1.6 1.6 0 0 0 5.2 18 L 12.6 10.6 A 4.5 4.5 0 0 0 18.5 6.5 L 16 9 L 13 8 L 12 5 Z" className="minivan-icon-fill" />
  ),
  recirc: (
    <>
      <path d="M 3 14 Q 3 5 11 5 Q 17 5 17 10 Q 17 14 12 14 L 8 14" className="minivan-icon-line" />
      <path d="M 9.5 11 L 6 14 L 9.5 17" className="minivan-icon-line" />
      <path d="M 2 17.5 L 18 17.5" className="minivan-icon-line" />
    </>
  ),
  exhaust: (
    <>
      <rect x="2" y="8" width="9" height="5" rx="1" className="minivan-icon-fill" />
      <path d="M 13 7 Q 15 8.5 13 10.5 Q 11 12.5 13 14" className="minivan-icon-line" />
      <path d="M 16.5 6 Q 18.5 8 16.5 10.5 Q 14.5 13 16.5 15" className="minivan-icon-line" />
    </>
  ),
};

function Lamp({ icon, lit, value, label, status }: { icon: string; lit?: boolean; value: string; label: string; status?: string }) {
  return (
    <div className="minivan-telltale">
      <svg className="minivan-telltale-icon" viewBox="0 0 20 20" aria-hidden="true">
        <g className={lit ? 'minivan-lamp-lit-green' : 'minivan-telltale-off'}>{LAMP_ICONS[icon]}</g>
      </svg>
      <dt>{label}</dt>
      <dd>
        {value}
        {status && <span className="minivan-telltale-status"> {status}</span>}
      </dd>
    </div>
  );
}

function HourStrip({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const peak = Math.max(0, ...values);
  return (
    <div className="minivan-hours">
      <span className="minivan-panel-tag" aria-hidden="true">
        24H
      </span>
      <div className="minivan-hour-bars" role="img" aria-label={`Tokens per hour, last 24 hours, oldest first: ${values.map(formatTokens).join(', ')}`}>
        {values.map((v, i) => (
          <span key={i} className={`minivan-hour ${i === values.length - 1 ? 'minivan-hour-now' : ''}`}>
            <span className="minivan-hour-fill" style={{ height: `${v > 0 ? Math.max(8, (v / max) * 100) : 0}%` }} />
          </span>
        ))}
      </div>
      <span className="minivan-hours-peak" aria-hidden="true">
        PEAK
        <b>{formatTokens(peak)}</b>
      </span>
    </div>
  );
}

/* ---------- segment digits ---------- */

const SEG_MAP: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  ' ': '',
};
const SEG_T = 2.2;
const SEG_G = 0.45;
const hSeg = (y: number) => {
  const [x1, x2, h] = [1 + SEG_G, 11 - SEG_G, SEG_T / 2];
  return `M ${x1} ${y} L ${x1 + h} ${y - h} L ${x2 - h} ${y - h} L ${x2} ${y} L ${x2 - h} ${y + h} L ${x1 + h} ${y + h} Z`;
};
const vSeg = (x: number, y1: number, y2: number) => {
  const [a, b, h] = [y1 + SEG_G, y2 - SEG_G, SEG_T / 2];
  return `M ${x} ${a} L ${x + h} ${a + h} L ${x + h} ${b - h} L ${x} ${b} L ${x - h} ${b - h} L ${x - h} ${a + h} Z`;
};
const SEGMENTS: [string, string][] = [
  ['a', hSeg(1)],
  ['b', vSeg(11, 1, 10)],
  ['c', vSeg(11, 10, 19)],
  ['d', hSeg(19)],
  ['e', vSeg(1, 10, 19)],
  ['f', vSeg(1, 1, 10)],
  ['g', hSeg(10)],
];
const CELL_W = 14;
const CELL_H = 20;

function glyphs(text: string, cells: number): { on: string; dp: boolean }[] {
  const out: { on: string; dp: boolean }[] = [];
  for (const ch of text) {
    if (ch === '.' && out.length) out[out.length - 1].dp = true;
    else out.push({ on: SEG_MAP[ch] ?? '', dp: false });
  }
  while (out.length < cells) out.unshift({ on: '', dp: false });
  return out;
}

/** Seven-segment digits drawn inside an existing SVG. Every cell keeps an unlit 8 behind it. */
function SegGlyphs({ text, cells, x, y, height, className }: { text: string; cells: number; x: number; y: number; height: number; className: string }) {
  const scale = height / CELL_H;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} className={`minivan-seg ${className}`}>
      {glyphs(text, cells).map((g, i) => (
        <g key={i} transform={`translate(${i * CELL_W + 1.2} 0) skewX(-6)`}>
          {SEGMENTS.map(([name, d]) => (
            <path key={name} d={d} className={g.on.includes(name) ? 'minivan-seg-on' : 'minivan-seg-off'} />
          ))}
          <circle cx="12.6" cy="19" r="1.15" className={g.dp ? 'minivan-seg-on' : 'minivan-seg-off'} />
        </g>
      ))}
    </g>
  );
}

/** Segment digits as an inline element (no screen-reader text; the parent labels it). */
function SegGlyphsHtml({ text, cells, height, className }: { text: string; cells: number; height: number; className: string }) {
  const n = Math.max(cells, glyphs(text, 0).length);
  return (
    <svg className="minivan-seg-svg" viewBox={`0 0 ${n * CELL_W} ${CELL_H}`} height={height} width={(height * n * CELL_W) / CELL_H} aria-hidden="true">
      <SegGlyphs text={text} cells={n} x={0} y={0} height={CELL_H} className={className} />
    </svg>
  );
}

/** Segment digits with the real value as text for screen readers. */
function Segments({ text, cells, height, label }: { text: string; cells: number; height: number; label: string }) {
  return (
    <span className="minivan-segments">
      <SegGlyphsHtml text={text} cells={cells} height={height} className="minivan-teal" />
      <span className="minivan-sr">{label}</span>
    </span>
  );
}

/* ---------- shared pieces ---------- */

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

function podLabel(agent: AgentUsage, showReset: boolean): string {
  const gear = agent.activity === 'active' ? 'in drive, active' : 'parked, idle';
  const limit = agent.limits[0];
  const counter = agent.counters?.[0];
  let reading: string;
  if (agent.status !== 'connected') reading = agent.note ?? 'no usage to read';
  else if (limit) {
    const reset = showReset ? formatReset(limit) : undefined;
    reading = `${100 - clampPct(limit.percentUsed)}% of ${limit.label} limit left${limit.percentUsed >= LOW_FUEL ? ', low' : ''}${reset ? `, ${reset}` : ''}`;
  } else if (counter) {
    const reset = showReset ? formatReset(counter) : undefined;
    reading = `${formatCounter(counter)} ${counter.label.toLowerCase()}${counter.scope ? ` (${counter.scope})` : ''}${reset ? `, ${reset}` : ''}`;
  } else reading = 'no limit reported';
  return `${agent.name}: ${reading}, ${gear}. Show details`;
}

function presetLabel(agent: AgentUsage): string {
  const limit = agent.limits[0];
  const counter = agent.counters?.[0];
  let reading = 'no limit reported';
  if (agent.status !== 'connected') reading = agent.note ?? 'no usage to read';
  else if (limit) reading = `${100 - clampPct(limit.percentUsed)}% of ${limit.label} limit left${limit.percentUsed >= LOW_FUEL ? ', low' : ''}`;
  else if (counter) reading = `${formatCounter(counter)} ${counter.label.toLowerCase()}`;
  return `Preset: ${agent.name}, ${reading}. Show details`;
}

function shortReset(limit: LimitWindow): string | undefined {
  return formatReset(limit)?.replace('resets in ', '').replace('resets ', '');
}

/** "Weekly · all models" → "WEEKLY", short enough for a gauge face. */
function shortLabel(label: string): string {
  return truncate(label.split(' · ')[0].toUpperCase(), 8);
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function wrap(text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  if (out.length > lines) out.splice(lines - 1, out.length, truncate(out.slice(lines - 1).join(' '), width));
  return out;
}

/** "33.9M" → digits "33.9" and unit "M". */
function splitUnit(formatted: string): { digits: string; unit: string } {
  const m = formatted.match(/^([\d.]+)(\D*)$/);
  return m ? { digits: m[1], unit: m[2] } : { digits: '', unit: formatted };
}

/** Segment-safe text: drop thousands separators (the screen-reader label keeps them). */
function segText(text: string): string {
  return text.replace(/,/g, '');
}

function clampPct(pct: number): number {
  return Math.round(Math.min(100, Math.max(0, pct)));
}

/** The smallest 1, 2 or 5 × 10ⁿ at or above the value, so the needle always has room. */
function niceMax(value: number): number {
  const v = Math.max(1_000, value);
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** A point at `deg` clockwise from 12 o'clock, `r` from a centre at (c, c). */
function polar(c: number, deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [c + r * Math.sin(rad), c - r * Math.cos(rad)];
}

function arcPath(c: number, from: number, to: number, r: number): string {
  const [x1, y1] = polar(c, from, r);
  const [x2, y2] = polar(c, to, r);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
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
