import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { SkinManifest, UsageSnapshot, WidgetMode } from '../shared/skin-api';

export interface WidgetState {
  skinId: string;
  mode: WidgetMode;
}

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  onSnapshot: (callback: (snapshot: UsageSnapshot) => void) => subscribe('snapshot', callback),
  onState: (callback: (state: WidgetState) => void) => subscribe('state', callback),
  setMode: (mode: WidgetMode) => ipcRenderer.send('set-mode', mode),
  setSkin: (skinId: string) => ipcRenderer.send('set-skin', skinId),
  reportSkins: (skins: SkinManifest[]) => ipcRenderer.send('skins', skins),
  hide: () => ipcRenderer.send('hide'),
};

export type TokenBoothApi = typeof api;

contextBridge.exposeInMainWorld('tokenBooth', api);
