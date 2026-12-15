import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, screen, shell, Tray } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Preferences, SkinManifest, UsageSnapshot, WidgetMode } from '../shared/skin-api';
import { WINDOW_SIZES, windowSize, type ShellView, type UpdateInfo, type WidgetState } from '../shared/widget';
import { buildSnapshot, createAdapters } from './adapters';
import { captureAll, fixtureSnapshot, screenshotDir } from './screenshots';
import { checkForUpdate, DMG_URL, INSTALL_COMMAND } from './updates';

const REFRESH_MS = 10_000;
const UPDATE_CHECK_MS = 24 * 60 * 60 * 1000;
const FIRST_UPDATE_CHECK_MS = 15_000;
const SKIN_GUIDE_URL = 'https://github.com/samanthajeet/token-booth/blob/main/SKINS.md';

interface Settings {
  skinId: string;
  mode: WidgetMode;
  alwaysOnTop: boolean;
  preferences: Preferences;
  checkForUpdates: boolean;
  position?: { x: number; y: number };
}

const settingsPath = () => join(app.getPath('userData'), 'settings.json');
let settings: Settings = {
  skinId: 'neon-hud',
  mode: 'expanded',
  alwaysOnTop: true,
  preferences: { showResetTimes: true },
  checkForUpdates: true,
};
let skins: SkinManifest[] = [];
let snapshot: UsageSnapshot | null = null;
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
/** Only set while taking screenshots: forces the face the widget shows. */
let forcedView: { view: ShellView; agentId?: string } | undefined;
const adapters = createAdapters();
let update: UpdateInfo | null = null;

/** Lets you see the update notice from source: `TOKEN_BOOTH_PRETEND_VERSION=0.0.1 npm run dev`. */
const runningVersion = () => (!app.isPackaged && process.env.TOKEN_BOOTH_PRETEND_VERSION) || app.getVersion();

function loadSettings(): void {
  try {
    const saved = JSON.parse(readFileSync(settingsPath(), 'utf8'));
    settings = { ...settings, ...saved, preferences: { ...settings.preferences, ...saved.preferences } };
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
  return { x: workArea.x + workArea.width - WINDOW_SIZES.expanded.width - 16, y: workArea.y + 16 };
}

function createWindow(): void {
  const { x, y } = settings.position ?? defaultPosition();
  win = new BrowserWindow({
    ...WINDOW_SIZES[settings.mode],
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
    // The widget is never focused, so without this macOS spends the first click on focusing it.
    acceptFirstMouse: true,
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

  win.once('ready-to-show', () => win?.showInactive());
  win.webContents.on('did-finish-load', pushAll);

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

function applyAlwaysOnTop(): void {
  win?.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
}

function pushAll(): void {
  const state: WidgetState = {
    version: runningVersion(),
    skinId: settings.skinId,
    mode: settings.mode,
    alwaysOnTop: settings.alwaysOnTop,
    launchAtLogin: app.isPackaged ? app.getLoginItemSettings().openAtLogin : null,
    preferences: settings.preferences,
    checkForUpdates: settings.checkForUpdates,
    update,
    forcedView,
  };
  win?.webContents.send('state', state);
  if (snapshot) win?.webContents.send('snapshot', snapshot);
}

/** The card height the widget page asked for: shorter for compact summary, taller for long settings. */
let cardHeight: number | undefined;

/** Resizes from the top-right corner, where the widget is usually docked, and keeps it on screen. */
function applySize(): void {
  if (!win) return;
  const bounds = win.getBounds();
  const size = windowSize(settings.mode, cardHeight);
  const { workArea } = screen.getDisplayMatching(bounds);
  const x = bounds.x + bounds.width - size.width;
  const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - size.height));
  win.setBounds({ x, y, ...size });
}

function setMode(mode: WidgetMode): void {
  settings.mode = mode;
  saveSettings();
  applySize();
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

function setAlwaysOnTop(on: boolean): void {
  settings.alwaysOnTop = on;
  saveSettings();
  applyAlwaysOnTop();
  pushAll();
  rebuildTray();
}

function toggleWindow(): void {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
}

function openSettings(): void {
  if (!win) return;
  win.showInactive();
  win.webContents.send('open-settings');
}

let dragStart: { cursor: { x: number; y: number }; window: { x: number; y: number } } | undefined;

function rebuildTray(): void {
  if (!tray) {
    tray = new Tray(nativeImage.createEmpty());
    tray.setTitle('◉');
    tray.setToolTip('Token Booth');
  }
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(update
        ? [{ label: `Update available: v${update.version}…`, click: openSettings }, { type: 'separator' as const }]
        : []),
      { label: 'Show / hide widget', click: toggleWindow },
      { label: 'Settings…', click: openSettings },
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
        click: (item) => setAlwaysOnTop(item.checked),
      },
      { type: 'separator' },
      { label: 'Quit Token Booth', role: 'quit' },
    ]),
  );
}

async function checkUpdates(): Promise<void> {
  if (!settings.checkForUpdates || screenshotDir) return;
  const found = await checkForUpdate(runningVersion());
  if (!settings.checkForUpdates || found?.version === update?.version) return;
  update = found;
  rebuildTray();
  pushAll();
}

async function refresh(): Promise<void> {
  snapshot = screenshotDir ? fixtureSnapshot() : await buildSnapshot(adapters);
  win?.webContents.send('snapshot', snapshot);
}

function takeScreenshots(): void {
  if (!win) return;
  const detailsAgent = snapshot?.agents.find((a) => a.status === 'connected')?.id;
  void captureAll(win, skins, (skinId, mode, view) => {
    settings.skinId = skinId;
    forcedView = { view, agentId: view === 'details' ? detailsAgent : undefined };
    setMode(mode);
  }).then((files) => {
    console.log(files.join('\n'));
    app.quit();
  });
}

app.whenReady().then(() => {
  loadSettings();
  app.dock?.hide();

  ipcMain.on('set-mode', (_e, mode: unknown) => {
    if (mode === 'expanded' || mode === 'compact') setMode(mode);
  });
  ipcMain.on('set-skin', (_e, skinId: unknown) => {
    if (typeof skinId === 'string') setSkin(skinId);
  });
  ipcMain.on('set-launch-at-login', (_e, on: unknown) => {
    if (typeof on !== 'boolean' || !app.isPackaged) return;
    app.setLoginItemSettings({ openAtLogin: on });
    pushAll();
  });
  ipcMain.on('set-always-on-top', (_e, on: unknown) => {
    if (typeof on === 'boolean') setAlwaysOnTop(on);
  });
  ipcMain.on('set-preference', (_e, key: unknown, value: unknown) => {
    if (key === 'showResetTimes' && typeof value === 'boolean') {
      settings.preferences = { ...settings.preferences, [key]: value };
      saveSettings();
      pushAll();
    }
  });
  ipcMain.on('open-skin-guide', () => void shell.openExternal(SKIN_GUIDE_URL));
  ipcMain.on('set-check-for-updates', (_e, on: unknown) => {
    if (typeof on !== 'boolean') return;
    settings.checkForUpdates = on;
    saveSettings();
    if (on) {
      void checkUpdates();
    } else {
      update = null;
      rebuildTray();
    }
    pushAll();
  });
  ipcMain.handle('copy-install-command', () => clipboard.writeText(INSTALL_COMMAND));
  ipcMain.on('download-update', () => void shell.openExternal(DMG_URL));
  ipcMain.on('open-release-notes', () => {
    if (update) void shell.openExternal(update.notesUrl);
  });
  ipcMain.on('set-card-height', (_e, height: unknown) => {
    const next = typeof height === 'number' && height >= 80 && height < 2000 ? Math.ceil(height) : undefined;
    if (next === cardHeight) return;
    cardHeight = next;
    applySize();
  });
  ipcMain.on('drag-start', () => {
    if (!win) return;
    const [x, y] = win.getPosition();
    dragStart = { cursor: screen.getCursorScreenPoint(), window: { x, y } };
  });
  ipcMain.on('drag-move', () => {
    if (!win || !dragStart) return;
    const cursor = screen.getCursorScreenPoint();
    win.setPosition(
      dragStart.window.x + cursor.x - dragStart.cursor.x,
      dragStart.window.y + cursor.y - dragStart.cursor.y,
    );
  });
  ipcMain.on('drag-end', () => {
    if (!win || !dragStart) return;
    dragStart = undefined;
    const [x, y] = win.getPosition();
    settings.position = { x, y };
    saveSettings();
  });
  ipcMain.on('skins', (_e, list: unknown) => {
    skins = Array.isArray(list) ? (list as SkinManifest[]) : [];
    if (!skins.some((s) => s.id === settings.skinId) && skins[0]) setSkin(skins[0].id);
    rebuildTray();
    if (screenshotDir) takeScreenshots();
  });

  createWindow();
  rebuildTray();
  void refresh();
  if (!screenshotDir) {
    setInterval(() => void refresh(), REFRESH_MS);
    setTimeout(() => void checkUpdates(), FIRST_UPDATE_CHECK_MS);
    setInterval(() => void checkUpdates(), UPDATE_CHECK_MS);
  }
});

// The widget lives in the menu bar; closing its window does not quit the app.
app.on('window-all-closed', () => {});
