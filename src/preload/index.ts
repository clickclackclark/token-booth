import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Preferences, SkinManifest, UsageSnapshot, WidgetMode } from '../shared/skin-api';
import type { WidgetState } from '../shared/widget';

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  onSnapshot: (callback: (snapshot: UsageSnapshot) => void) => subscribe('snapshot', callback),
  onState: (callback: (state: WidgetState) => void) => subscribe('state', callback),
  onOpenSettings: (callback: () => void) => subscribe('open-settings', callback),
  setCardHeight: (height: number) => ipcRenderer.send('set-card-height', height),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: () => ipcRenderer.send('drag-move'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  setMode: (mode: WidgetMode) => ipcRenderer.send('set-mode', mode),
  setSkin: (skinId: string) => ipcRenderer.send('set-skin', skinId),
  setAlwaysOnTop: (on: boolean) => ipcRenderer.send('set-always-on-top', on),
  setLaunchAtLogin: (on: boolean) => ipcRenderer.send('set-launch-at-login', on),
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) =>
    ipcRenderer.send('set-preference', key, value),
  openSkinGuide: () => ipcRenderer.send('open-skin-guide'),
  setCheckForUpdates: (on: boolean) => ipcRenderer.send('set-check-for-updates', on),
  /** Copies the one-line install command; resolves once it's on the clipboard. */
  copyInstallCommand: (): Promise<void> => ipcRenderer.invoke('copy-install-command'),
  downloadUpdate: () => ipcRenderer.send('download-update'),
  openReleaseNotes: () => ipcRenderer.send('open-release-notes'),
  reportSkins: (skins: SkinManifest[]) => ipcRenderer.send('skins', skins),
};

export type TokenBoothApi = typeof api;

contextBridge.exposeInMainWorld('tokenBooth', api);
