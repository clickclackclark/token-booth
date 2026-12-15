import { Component, useEffect, useState, type ReactNode } from 'react';
import type { UsageSnapshot, WidgetMode } from '@token-booth/skin-api';
import { skins } from './skins';

export function App() {
  const [snapshot, setSnapshot] = useState<UsageSnapshot | null>(null);
  const [mode, setMode] = useState<WidgetMode>('expanded');
  const [skinId, setSkinId] = useState(skins[0]?.manifest.id);

  useEffect(() => {
    window.tokenBooth.reportSkins(skins.map((s) => s.manifest));
    const offSnapshot = window.tokenBooth.onSnapshot(setSnapshot);
    const offState = window.tokenBooth.onState((state) => {
      setMode(state.mode);
      setSkinId(state.skinId);
    });
    return () => {
      offSnapshot();
      offState();
    };
  }, []);

  const skin = skins.find((s) => s.manifest.id === skinId) ?? skins[0];
  if (!skin) return null;
  const nextMode = mode === 'expanded' ? 'compact' : 'expanded';

  return (
    <div className={`tb-shell tb-${mode}`}>
      <div className="tb-controls">
        <button
          type="button"
          aria-label={mode === 'expanded' ? 'Collapse widget' : 'Expand widget'}
          onClick={() => window.tokenBooth.setMode(nextMode)}
        >
          {mode === 'expanded' ? '–' : '+'}
        </button>
        <button type="button" aria-label="Hide widget" onClick={() => window.tokenBooth.hide()}>
          ×
        </button>
      </div>
      <SkinBoundary key={skin.manifest.id} name={skin.manifest.name}>
        <skin.Component snapshot={snapshot} mode={mode} />
      </SkinBoundary>
    </div>
  );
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
        The “{this.props.name}” skin crashed. Pick another from the menu bar.
      </div>
    );
  }
}
