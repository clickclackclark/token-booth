import { Component, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import type { Preferences, SkinActions, UsageSnapshot, WidgetMode } from '@token-booth/skin-api';
import { CARD_MARGIN, CARD_SIZES, type UpdateInfo, type WidgetState } from '../../shared/widget';
import { Settings } from './Settings';
import { useHeight } from './useHeight';
import { skins, themeVariables } from './skins';

export function App() {
  const [snapshot, setSnapshot] = useState<UsageSnapshot | null>(null);
  const [mode, setMode] = useState<WidgetMode>('expanded');
  const [skinId, setSkinId] = useState(skins[0]?.manifest.id);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [launchAtLogin, setLaunchAtLogin] = useState<boolean | null>(null);
  const [preferences, setPreferences] = useState<Preferences>({ showResetTimes: true });
  const [version, setVersion] = useState('');
  const [checkForUpdates, setCheckForUpdates] = useState(true);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [detailsFor, setDetailsFor] = useState<string | undefined>();
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    window.tokenBooth.reportSkins(skins.map((s) => s.manifest));
    const offSnapshot = window.tokenBooth.onSnapshot(setSnapshot);
    const offState = window.tokenBooth.onState((state: WidgetState) => {
      setMode(state.mode);
      setSkinId(state.skinId);
      setAlwaysOnTop(state.alwaysOnTop);
      setLaunchAtLogin(state.launchAtLogin);
      setPreferences(state.preferences);
      setVersion(state.version);
      setCheckForUpdates(state.checkForUpdates);
      setUpdate(state.update);
      if (state.forcedView) {
        setSettingsOpen(state.forcedView.view === 'settings');
        setDetailsFor(state.forcedView.view === 'details' ? state.forcedView.agentId : undefined);
      }
    });
    const offSettings = window.tokenBooth.onOpenSettings(() => setSettingsOpen(true));
    return () => {
      offSnapshot();
      offState();
      offSettings();
    };
  }, []);

  const actions = useMemo<SkinActions>(
    () => ({ openDetails: (agentId) => setDetailsFor(agentId), back: () => setDetailsFor(undefined) }),
    [],
  );

  const drag = useWindowDrag();
  const flipped = detailsFor !== undefined && !settingsOpen;
  const card = CARD_SIZES[mode];
  // Compact summary hugs the skin's content; details and settings use the full card.
  const fit = mode === 'compact' && !flipped && !settingsOpen;
  const [fitHeight, setFitHeight] = useState<number>();
  const [panelHeight, setPanelHeight] = useState<number>();
  const front = useHeight<HTMLElement>(setFitHeight, fit);

  let cardHeight = card.height;
  if (fit && fitHeight) cardHeight = fitHeight;
  if (settingsOpen && panelHeight) cardHeight = Math.max(card.height, panelHeight);
  useEffect(() => window.tokenBooth.setCardHeight(cardHeight), [cardHeight]);

  const skin = skins.find((s) => s.manifest.id === skinId) ?? skins[0];
  if (!skin) return null;
  const SkinView = skin.Component;
  const theme = skin.manifest.theme;

  return (
    <div
      {...drag}
      className={`tb-shell tb-${mode} ${fit ? 'tb-fit' : ''} ${theme.dark ? 'tb-dark' : 'tb-light'}`}
      style={{ ...themeVariables(theme), '--tb-card-w': `${card.width}px`, '--tb-card-h': `${card.height}px`, '--tb-margin': `${CARD_MARGIN}px` } as CSSProperties}
    >
      <div className="tb-stage">
        <div className={`tb-flipper ${flipped ? 'tb-flipped' : ''}`}>
          <section ref={front} className="tb-face tb-front" aria-label="All agents" inert={flipped || settingsOpen}>
            <SkinBoundary key={`${skin.manifest.id}-front`} name={skin.manifest.name}>
              <SkinView snapshot={snapshot} mode={mode} view="summary" preferences={preferences} actions={actions} />
            </SkinBoundary>
          </section>
          <section className="tb-face tb-back" aria-label="Agent details" inert={!flipped}>
            {detailsFor && (
              <SkinBoundary key={`${skin.manifest.id}-back`} name={skin.manifest.name}>
                <SkinView
                  snapshot={snapshot}
                  mode={mode}
                  view="details"
                  agentId={detailsFor}
                  preferences={preferences}
                  actions={actions}
                />
              </SkinBoundary>
            )}
          </section>
        </div>
        {settingsOpen && (
          <Settings
            skins={skins.map((s) => s.manifest)}
            activeSkinId={skin.manifest.id}
            preferences={preferences}
            alwaysOnTop={alwaysOnTop}
            launchAtLogin={launchAtLogin}
            version={version}
            checkForUpdates={checkForUpdates}
            update={update}
            onClose={() => setSettingsOpen(false)}
            onHeight={setPanelHeight}
          />
        )}
      </div>

      <div className="tb-bar">
        <div className="tb-segment" role="group" aria-label="Widget size">
          <button type="button" aria-pressed={mode === 'compact'} onClick={() => window.tokenBooth.setMode('compact')}>
            COMPACT
          </button>
          <button type="button" aria-pressed={mode === 'expanded'} onClick={() => window.tokenBooth.setMode('expanded')}>
            EXPANDED
          </button>
        </div>
        <button
          type="button"
          className="tb-icon-button"
          aria-label={`${settingsOpen ? 'Close settings' : 'Open settings'}${update ? ' (update available)' : ''}`}
          aria-pressed={settingsOpen}
          onClick={() => setSettingsOpen(!settingsOpen)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h9M19 6h1M4 12h3M13 12h7M4 18h11" />
            <circle cx="16" cy="6" r="2.5" />
            <circle cx="10" cy="12" r="2.5" />
            <circle cx="17.5" cy="18" r="2.5" />
          </svg>
          {update && <span className="tb-update-dot" aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

const INTERACTIVE = 'button, a, input, select, textarea, [role="button"], .no-drag';

/**
 * Moves the window when the user drags anywhere that isn't a control. The native
 * `-webkit-app-region: drag` is not used: macOS keeps hover and clicks inside a
 * drag region from reaching the page.
 */
function useWindowDrag() {
  const dragging = useRef(false);
  const end = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
    window.tokenBooth.dragEnd();
  };
  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (event.button !== 0 || (event.target as Element).closest(INTERACTIVE)) return;
      dragging.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      window.tokenBooth.dragStart();
    },
    onPointerMove() {
      if (dragging.current) window.tokenBooth.dragMove();
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}

class SkinBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="tb-skin-error" role="alert">
        The “{this.props.name}” skin crashed. Open settings below to pick another.
      </div>
    );
  }
}
