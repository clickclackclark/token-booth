import { useState } from 'react';
import { useHeight } from './useHeight';
import type { Preferences, SkinManifest } from '@token-booth/skin-api';
import type { UpdateInfo } from '../../shared/widget';

const INSTALL_COMMAND = 'curl -fsSL https://raw.githubusercontent.com/samanthajeet/token-booth/main/install.sh | bash';

interface Props {
  skins: SkinManifest[];
  activeSkinId: string;
  preferences: Preferences;
  alwaysOnTop: boolean;
  launchAtLogin: boolean | null;
  version: string;
  checkForUpdates: boolean;
  update: UpdateInfo | null;
  onClose(): void;
  /** Reports the panel's height, which can be more than the card's. */
  onHeight(height: number): void;
}

/** The settings page is the app's, drawn in the active skin's theme, so no skin can break it. */
export function Settings(props: Props) {
  const { skins, activeSkinId, preferences, alwaysOnTop, launchAtLogin, version, checkForUpdates, update, onClose, onHeight } = props;
  const panel = useHeight<HTMLElement>(onHeight);
  return (
    <section ref={panel} className="tb-settings" aria-label="Settings">
      <header className="tb-settings-header">
        <h2>SETTINGS</h2>
        <button type="button" className="tb-icon-button" aria-label="Close settings" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      {update && <UpdateNotice update={update} version={version} />}

      <div className="tb-settings-body">
        <div className="tb-settings-column">
          <Toggle
            label="Show reset times"
            description="When each limit window refills"
            on={preferences.showResetTimes}
            onChange={(on) => window.tokenBooth.setPreference('showResetTimes', on)}
          />
          <Toggle
            label="Always on top"
            description="Keep the widget above other windows"
            on={alwaysOnTop}
            onChange={(on) => window.tokenBooth.setAlwaysOnTop(on)}
          />
          <Toggle
            label="Launch at login"
            description={launchAtLogin === null ? 'Available in the downloaded app' : 'Start Token Booth when you log in'}
            on={launchAtLogin ?? false}
            disabled={launchAtLogin === null}
            onChange={(on) => window.tokenBooth.setLaunchAtLogin(on)}
          />
          <Toggle
            label="Check for updates"
            description={`Asks GitHub once a day · v${version}`}
            on={checkForUpdates}
            onChange={(on) => window.tokenBooth.setCheckForUpdates(on)}
          />
        </div>

        <div className="tb-settings-column">
          <h3 id="tb-skin-heading">SKIN</h3>
          <ul className="tb-skin-list" aria-labelledby="tb-skin-heading">
            {skins.map((skin) => (
              <li key={skin.id}>
                <button
                  type="button"
                  className="tb-skin-option"
                  aria-pressed={skin.id === activeSkinId}
                  onClick={() => window.tokenBooth.setSkin(skin.id)}
                >
                  <span className="tb-swatches" aria-hidden="true">
                    {skin.theme.agents.slice(0, 3).map((color) => (
                      <span key={color} style={{ background: color }} />
                    ))}
                  </span>
                  <span className="tb-skin-name">{skin.name}</span>
                  <span className="tb-skin-mark">{skin.id === activeSkinId ? 'ACTIVE' : skin.author}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="tb-add-skin" onClick={() => window.tokenBooth.openSkinGuide()}>
            + ADD YOUR OWN SKIN
          </button>
        </div>
      </div>
    </section>
  );
}

function UpdateNotice({ update, version }: { update: UpdateInfo; version: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void window.tokenBooth.copyInstallCommand().then(() => setCopied(true));
  };
  return (
    <section className="tb-update" aria-labelledby="tb-update-title">
      <div className="tb-update-head">
        <h3 id="tb-update-title">
          UPDATE AVAILABLE · v{update.version} <span className="tb-update-current">(YOU HAVE v{version})</span>
        </h3>
        <button type="button" className="tb-link" onClick={() => window.tokenBooth.openReleaseNotes()}>
          What's new
        </button>
      </div>
      <div className="tb-update-options">
        <div className="tb-update-option">
          <div className="tb-toggle-label">In Terminal (quickest)</div>
          <code className="tb-update-command">{INSTALL_COMMAND}</code>
          <div className="tb-toggle-description tb-update-long">Paste it into Terminal. It quits this app, installs the update and reopens it, with no security prompts.</div>
          <div className="tb-toggle-description tb-update-short">Paste it into Terminal. No security prompts.</div>
          <button type="button" className="tb-update-button" onClick={copy}>
            {copied ? 'COPIED ✓' : 'COPY COMMAND'}
          </button>
        </div>
        <div className="tb-update-option">
          <div className="tb-toggle-label">Or download the DMG</div>
          <ol className="tb-update-steps tb-update-long">
            <li>Quit Token Booth from ◉ in the menu bar.</li>
            <li>Open the DMG and drag Token Booth into Applications. Choose Replace.</li>
            <li>Open it and click Done, then go to System Settings → Privacy &amp; Security and click Open Anyway.</li>
          </ol>
          <div className="tb-toggle-description tb-update-short">
            Quit, replace the app, then click Open Anyway in System Settings → Privacy &amp; Security.
          </div>
          <button type="button" className="tb-update-button" onClick={() => window.tokenBooth.downloadUpdate()}>
            DOWNLOAD DMG
          </button>
        </div>
      </div>
    </section>
  );
}

interface ToggleProps {
  label: string;
  description: string;
  on: boolean;
  disabled?: boolean;
  onChange(on: boolean): void;
}

function Toggle({ label, description, on, disabled, onChange }: ToggleProps) {
  return (
    <div className="tb-toggle">
      <div>
        <div className="tb-toggle-label">{label}</div>
        <div className="tb-toggle-description">{description}</div>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
        <span className="tb-switch-track">
          <span className="tb-switch-knob" />
        </span>
      </button>
    </div>
  );
}
