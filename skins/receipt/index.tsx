import type { ReactNode } from 'react';
import type { AgentUsage, LimitWindow, SkinProps, UsageCounter } from '@token-booth/skin-api';
import { formatCacheHit, formatCounter, formatModel, formatReset, formatTokens } from '@token-booth/skin-api';
import './style.css';

/** At or above this share of a limit, the bar and figure print in the stamp colour. */
const WARN_AT = 80;

export default function Receipt(props: SkinProps) {
  const { snapshot, view, agentId } = props;
  if (view === 'details') {
    const agent = snapshot?.agents.find((a) => a.id === agentId);
    if (agent) return <Details {...props} agent={agent} />;
  }
  return <Summary {...props} />;
}

/* ---------- summary (front) ---------- */

function Summary({ snapshot, mode, preferences, actions }: SkinProps) {
  const agents = (snapshot?.agents ?? []).slice(0, 4);
  const compact = mode === 'compact';

  return (
    <Paper mode={mode}>
      {!compact && (
        <header className="receipt-head">
          <div className="receipt-brand">TOKEN BOOTH</div>
          <div className="receipt-sub">ADMIT ONE · {snapshot ? stamp(snapshot.generatedAt) : 'PRINTING…'}</div>
          <hr className="receipt-rule" />
        </header>
      )}

      {!snapshot && <p className="receipt-empty">SCANNING FOR AGENTS…</p>}
      {snapshot && agents.length === 0 && <p className="receipt-empty">NO AGENTS FOUND. USE CLAUDE CODE OR CODEX ONCE.</p>}

      <div className="receipt-items">
        {agents.map((agent) => (
          <Item key={agent.id} agent={agent} showReset={!compact && preferences.showResetTimes} onOpen={actions.openDetails} />
        ))}
      </div>

      {snapshot && agents.length > 0 && (
        <>
          <hr className="receipt-rule" />
          <div className="receipt-total">
            <span>TOTAL TODAY</span>
            <span>{formatTokens(snapshot.totals.today.total)} TOK</span>
          </div>
        </>
      )}

      {snapshot && !compact && (
        <footer className="receipt-foot">
          <div>
            <div className="receipt-label">LAST 7 DAYS · {formatTokens(snapshot.totals.last7Days.total)} TOK</div>
            <Week days={snapshot.totals.daily} />
          </div>
          <div className="receipt-thanks">
            THANK YOU FOR COMPUTING
            <br />
            KEEP THIS RECEIPT
          </div>
        </footer>
      )}
    </Paper>
  );
}

function Item({ agent, showReset, onOpen }: { agent: AgentUsage; showReset: boolean; onOpen(id: string): void }) {
  const limit = agent.limits[0];
  const counter = limit ? undefined : agent.counters?.[0];
  const connected = agent.status === 'connected';
  const value = connected ? formatTokens(agent.today.total) : '—';
  const content = (
    <>
      <span className="receipt-line">
        <b>{agent.name.toUpperCase()}</b>
        <span className="receipt-dots" />
        <b>{value}</b>
        {connected && <span className="receipt-chevron" aria-hidden="true">›</span>}
      </span>
      {limit && <LimitLine limit={limit} showReset={showReset} />}
      {counter && <CounterLine counter={counter} showReset={showReset} />}
      {!limit && !counter && (
        <span className="receipt-meta">{connected ? 'NO PLAN LIMIT REPORTED' : (agent.note ?? '').toUpperCase()}</span>
      )}
    </>
  );
  const label = `${agent.name}: ${value} tokens today${limit ? `, ${limit.percentUsed}% of ${limit.label} limit` : ''}. Show details`;
  return connected ? (
    <button type="button" className="receipt-item receipt-item-button" onClick={() => onOpen(agent.id)} aria-label={label}>
      {content}
    </button>
  ) : (
    <div className="receipt-item receipt-item-off">{content}</div>
  );
}

function LimitLine({ limit, showReset }: { limit: LimitWindow; showReset: boolean }) {
  const reset = showReset ? formatReset(limit) : undefined;
  const warn = limit.percentUsed >= WARN_AT;
  return (
    <span className={`receipt-meta receipt-limit ${warn ? 'receipt-warn' : ''}`}>
      <span className="receipt-limit-label">{limit.label.toUpperCase()}</span>
      <span className="receipt-bar" role="img" aria-label={`${limit.percentUsed}% used`}>
        <i style={{ width: `${Math.min(100, limit.percentUsed)}%` }} />
      </span>
      <span className="receipt-pct">{limit.percentUsed}%</span>
      {reset && <span className="receipt-reset">{reset.toUpperCase()}</span>}
    </span>
  );
}

/** A total with no allowance: printed as a line item, never as a bar. */
function CounterLine({ counter, showReset, detailed }: { counter: UsageCounter; showReset: boolean; detailed?: boolean }) {
  const reset = showReset ? formatReset(counter) : undefined;
  return (
    <span className="receipt-meta receipt-counter">
      <span className="receipt-line receipt-line-meta">
        {counter.label.toUpperCase()}
        <span className="receipt-dots" />
        <b>{formatCounter(counter)}</b>
      </span>
      {(reset || (detailed && counter.scope)) && (
        <span className="receipt-counter-note">{[detailed && counter.scope, reset].filter(Boolean).join(' · ').toUpperCase()}</span>
      )}
    </span>
  );
}

function Week({ days }: { days: { date: string; total: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.total));
  return (
    <div className="receipt-week" role="img" aria-label={`Tokens per day, last 7 days: ${days.map((d) => formatTokens(d.total)).join(', ')}`}>
      {days.map((d) => (
        <span key={d.date} className="receipt-day">
          <span className="receipt-day-track">
            <span className="receipt-day-bar" style={{ height: `${d.total ? Math.max(6, (d.total / max) * 100) : 0}%` }} />
          </span>
          <span className="receipt-day-name">{weekday(d.date)}</span>
        </span>
      ))}
    </div>
  );
}

/* ---------- details (back) ---------- */

function Details({ mode, preferences, actions, agent }: SkinProps & { agent: AgentUsage }) {
  const compact = mode === 'compact';
  const limits = agent.limits.slice(0, 2);
  const counters = limits.length ? [] : (agent.counters ?? []).slice(0, 2);
  const models = agent.modelsToday.slice(0, 3);
  const modelTotal = agent.modelsToday.reduce((n, m) => n + m.total, 0);

  return (
    <Paper mode={mode}>
      <header className="receipt-detail-head">
        <div>
          <div className="receipt-brand receipt-brand-left">{agent.name.toUpperCase()}</div>
          <div className="receipt-sub">ITEMIZED · TODAY{agent.plan ? ` · ${agent.plan.toUpperCase()} PLAN` : ''}</div>
        </div>
        <button type="button" className="receipt-stamp" onClick={actions.back} aria-label="Flip card back to all agents">
          ◂ {compact ? 'ALL' : 'ALL AGENTS'}
        </button>
      </header>
      <hr className="receipt-rule" />

      <div className="receipt-cols">
        <section>
          <div className="receipt-label">LIMITS</div>
          {limits.length === 0 && counters.length === 0 && <p className="receipt-meta">NO PLAN LIMIT REPORTED</p>}
          {counters.map((counter) => (
            <CounterLine key={counter.label} counter={counter} showReset={preferences.showResetTimes} detailed />
          ))}
          {limits.map((limit) => (
            <LimitLine key={limit.label} limit={limit} showReset={preferences.showResetTimes} />
          ))}
        </section>
        <section>
          <div className="receipt-label">MODELS</div>
          {models.length === 0 && <p className="receipt-meta">NO USAGE YET TODAY</p>}
          {models.map((m) => (
            <span key={m.model} className="receipt-line receipt-line-sm">
              {formatModel(m.model).toUpperCase()}
              <span className="receipt-dots" />
              {formatTokens(m.total)} <b>{modelTotal ? Math.round((m.total / modelTotal) * 100) : 0}%</b>
            </span>
          ))}
        </section>
      </div>
      <hr className="receipt-rule" />

      {compact ? (
        <div className="receipt-small receipt-small-ink">
          <span>{agent.sessionsToday} SESSIONS · {agent.toolCallsToday.toLocaleString()} TOOL CALLS</span>
          <span>{formatCacheHit(agent)} CACHED</span>
        </div>
      ) : (
        <>
          <dl className="receipt-grid">
            <Row label="SESSIONS" value={String(agent.sessionsToday)} />
            <Row label="TOOL CALLS" value={agent.toolCallsToday.toLocaleString()} />
            <Row label="CACHE HIT" value={formatCacheHit(agent)} />
            <Row label="OUTPUT TOKENS" value={formatTokens(agent.today.output)} />
          </dl>
          <footer className="receipt-foot">
            <div>
              <div className="receipt-label">LAST 24 HRS</div>
              <Barcode values={agent.hourly} />
            </div>
            <div className="receipt-thanks">SUBTOTAL {formatTokens(agent.today.total)} TOK</div>
          </footer>
        </>
      )}
    </Paper>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function Barcode({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="receipt-barcode" role="img" aria-label={`Tokens per hour, last 24 hours: ${values.map(formatTokens).join(', ')}`}>
      {values.map((v, i) => (
        <span key={i} className={v ? '' : 'receipt-barcode-thin'} style={{ height: `${v ? Math.max(12, (v / max) * 100) : 100}%` }} />
      ))}
    </div>
  );
}

/* ---------- shared pieces ---------- */

function Paper({ mode, children }: { mode: string; children: ReactNode }) {
  return (
    <div className={`receipt-shadow receipt-${mode}`}>
      <div className="receipt-paper">{children}</div>
    </div>
  );
}

function stamp(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).replace(',', '');
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${date} · ${time}`.toUpperCase();
}

function weekday(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
}
