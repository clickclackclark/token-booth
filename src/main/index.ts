import { app, BrowserWindow, ipcMain, Menu, nativeImage, screen, Tray } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SkinManifest, UsageSnapshot, WidgetMode } from '../shared/skin-api';
import { buildSnapshot, createAdapters } from './adapters';
import { captureAll, fixtureSnapshot, screenshotDir } from './screenshots';

const REFRESH_MS = 10_000;
const SIZES: Record<WidgetMode, { width: number; height: number }> = {
  expanded: { width: 340, height: 440 },
  compact: { width: 280, height: 64 },
};

interface Settings {
  skinId: string;
  mode: WidgetMode;
  alwaysOnTop: boolean;
  position?: { x: number; y: number };
}

const settingsPath = () => join(app.getPath('userData'), 'settings.json');
let settings: Settings = { skinId: 'nebula', mode: 'expanded', alwaysOnTop: true };
let skins: SkinManifest[] = [];
let snapshot: UsageSnapshot | null = null;
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
const adapters = createAdapters();

function loadSettings(): void {
  try {
    settings = { ...settings, ...JSON.parse(readFileSync(settingsPath(), 'utf8')) };
  } catch {
    // first launch
  }
}

function saveSettings(): void {
  if (screenshotDir) return;
  writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
}

function defaultPosition(): { x: number; y: number } {
  const { workArea } = screen.getPrimaryDisplay();
  return { x: workArea.x + workArea.width - SIZES.expanded.width - 16, y: workArea.y + 16 };
}

function createWindow(): void {
  const { x, y } = settings.position ?? defaultPosition();
  win = new BrowserWindow({
    ...SIZES[settings.mode],
    x,
    y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  applyAlwaysOnTop();
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // Skins are third-party code: keep them inside the widget.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  win.on('moved', () => {
    if (!win) return;
    const [nx, ny] = win.getPosition();
    settings.position = { x: nx, y: ny };
    saveSettings();
  });
  win.once('ready-to-show', () => win?.showInactive());
  win.webContents.on('did-finish-load', pushAll);

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

function applyAlwaysOnTop(): void {
  win?.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
}

function pushAll(): void {
  win?.webContents.send('state', { skinId: settings.skinId, mode: settings.mode });
  if (snapshot) win?.webContents.send('snapshot', snapshot);
}

function setMode(mode: WidgetMode): void {
  settings.mode = mode;
  saveSettings();
  win?.setBounds({ ...win.getBounds(), ...SIZES[mode] });
  pushAll();
  rebuildTray();
}

function setSkin(skinId: string): void {
  if (!skins.some((s) => s.id === skinId)) return;
  settings.skinId = skinId;
  saveSettings();
  pushAll();
  rebuildTray();
}

function toggleWindow(): void {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
}

function rebuildTray(): void {
  if (!tray) {
    tray = new Tray(nativeImage.createEmpty());
    tray.setTitle('◉');
    tray.setToolTip('Token Booth');
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show / hide widget', click: toggleWindow },
      {
        label: settings.mode === 'expanded' ? 'Compact view' : 'Expanded view',
        click: () => setMode(settings.mode === 'expanded' ? 'compact' : 'expanded'),
      },
      {
        label: 'Skin',
        submenu: skins.map((skin) => ({
          label: `${skin.name} — ${skin.author}`,
          type: 'radio' as const,
          checked: skin.id === settings.skinId,
          click: () => setSkin(skin.id),
        })),
      },
      {
        label: 'Always on top',
        type: 'checkbox',
        checked: settings.alwaysOnTop,
        click: (item) => {
          settings.alwaysOnTop = item.checked;
          saveSettings();
          applyAlwaysOnTop();
        },
      },
      { type: 'separator' },
      { label: 'Quit Token Booth', role: 'quit' },
    ]),
  );
}

async function refresh(): Promise<void> {
  snapshot = screenshotDir ? fixtureSnapshot() : await buildSnapshot(adapters);
  win?.webContents.send('snapshot', snapshot);
}

app.whenReady().then(() => {
  loadSettings();
  app.dock?.hide();

  ipcMain.on('set-mode', (_e, mode: WidgetMode) => {
    if (mode === 'expanded' || mode === 'compact') setMode(mode);
  });
  ipcMain.on('set-skin', (_e, skinId: unknown) => {
    if (typeof skinId === 'string') setSkin(skinId);
  });
  ipcMain.on('hide', () => win?.hide());
  ipcMain.on('skins', (_e, list: SkinManifest[]) => {
    skins = Array.isArray(list) ? list : [];
    if (!skins.some((s) => s.id === settings.skinId) && skins[0]) setSkin(skins[0].id);
    rebuildTray();
    if (screenshotDir && win) {
      void captureAll(win, skins, (skinId, mode) => {
        settings.skinId = skinId;
        settings.mode = mode;
        win?.setBounds({ ...win.getBounds(), ...SIZES[mode] });
        pushAll();
      }).then((files) => {
        console.log(files.join('\n'));
        app.quit();
      });
    }
  });

  createWindow();
  rebuildTray();
  void refresh();
  setInterval(() => void refresh(), REFRESH_MS);
});

// The widget lives in the menu bar; closing its window does not quit the app.
app.on('window-all-closed', () => {});
