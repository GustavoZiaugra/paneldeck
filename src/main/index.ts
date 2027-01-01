import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  screen,
  shell,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AppInfo, Settings, SpreadsheetData, WorkspaceData } from '../shared/types';
import type { IpcResult, PanelBounds } from '../shared/api';
import { AppLogger } from './store';
import { getSettings, setSettings } from './settings';
import {
  getWorkspaceData,
  mergeImportedWorkspaces,
  saveWorkspaceData,
} from './workspaces';
import { SessionManager, chromeUserAgent } from './sessions';
import { PanelManager } from './panels';
import { DownloadManager } from './downloads';
import { ExtensionManager } from './extensions';
import { ReminderManager } from './reminders';
import { SpreadsheetManager } from './spreadsheet';
import { UpdateManager } from './updater';
import { syncGpuPreference } from './gpu';

const appId = 'dev.paneldeck.app';

const smokeUserData = process.env.PANELDECK_SMOKE_USER_DATA;
if (smokeUserData) {
  fs.mkdirSync(smokeUserData, { recursive: true });
  app.setPath('userData', smokeUserData);
}

if (process.platform === 'win32') app.setAppUserModelId(appId);

// Windows native occlusion tracking can falsely mark sibling WebContentsViews
// (which share the same BrowserWindow area) as occluded, throttling hidden
// panels and embedded media such as the Twitch player in grid layouts.
const existingDisabledFeatures = app.commandLine.getSwitchValue('disable-features');
app.commandLine.appendSwitch(
  'disable-features',
  existingDisabledFeatures
    ? `${existingDisabledFeatures},CalculateNativeWinOcclusion`
    : 'CalculateNativeWinOcclusion',
);
// Embedded players (e.g. Huntera's Twitch bonus window) must be able to start
// playback without requiring an extra click from the user.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let logger: AppLogger;
let sessions: SessionManager;
let panels: PanelManager;
let downloads: DownloadManager;
let extensions: ExtensionManager;
let reminders: ReminderManager;
let spreadsheet: SpreadsheetManager;
let updater: UpdateManager;

const WINDOW_DEFAULTS = { width: 1360, height: 820, minWidth: 960, minHeight: 600 };
let windowStateFile = '';

function windowStatePath(): string {
  return path.join(app.getPath('userData'), windowStateFile || 'window-state.json');
}

function loadWindowState(): { bounds: Electron.Rectangle; maximized: boolean } {
  const fallback = {
    bounds: { x: undefined as unknown as number, y: undefined as unknown as number, ...WINDOW_DEFAULTS },
    maximized: false,
  };
  try {
    const raw = JSON.parse(fs.readFileSync(windowStatePath(), 'utf8')) as {
      bounds?: { x: number; y: number; width: number; height: number };
      maximized?: boolean;
    };
    if (!raw.bounds) return fallback;
    const { bounds } = raw;
    const fits = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      return (
        bounds.x + bounds.width > area.x + 40 &&
        bounds.y + bounds.height > area.y + 40 &&
        bounds.x < area.x + area.width - 40 &&
        bounds.y < area.y + area.height - 40
      );
    });
    if (!fits) return { bounds: fallback.bounds, maximized: false };
    return {
      bounds: {
        x: bounds.x,
        y: bounds.y,
        width: Math.max(WINDOW_DEFAULTS.minWidth, bounds.width),
        height: Math.max(WINDOW_DEFAULTS.minHeight, bounds.height),
      },
      maximized: Boolean(raw.maximized),
    };
  } catch {
    return fallback;
  }
}

function saveWindowState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const maximized = mainWindow.isMaximized();
    const bounds = mainWindow.getNormalBounds();
    fs.mkdirSync(path.dirname(windowStatePath()), { recursive: true });
    fs.writeFileSync(windowStatePath(), JSON.stringify({ bounds, maximized }, null, 2), 'utf8');
  } catch {
    /* ignore */
  }
}

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);
}

function createWindow(): void {
  const stored = loadWindowState();
  const win = new BrowserWindow({
    ...stored.bounds,
    minWidth: WINDOW_DEFAULTS.minWidth,
    minHeight: WINDOW_DEFAULTS.minHeight,
    show: false,
    backgroundColor: '#0b1220',
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: process.platform === 'darwin' ? { x: 12, y: 14 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => {
    if (stored.maximized) win.maximize();
    win.show();
  });
  win.on('maximize', () => {
    win.webContents.send('window:maximized-changed', true);
  });
  win.on('unmaximize', () => {
    win.webContents.send('window:maximized-changed', false);
  });
  win.on('resize', saveWindowState);
  win.on('move', saveWindowState);
  win.on('close', () => {
    saveWindowState();
    panels?.unmountAll();
  });
  win.on('closed', () => {
    mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL();
    if (url !== current && !url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function registerIpc(): void {
  ipcMain.on('window:minimize', (event) => {
    if (isTrustedSender(event)) mainWindow?.minimize();
  });
  ipcMain.on('window:toggle-maximize', (event) => {
    if (!isTrustedSender(event) || !mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', (event) => {
    if (isTrustedSender(event)) mainWindow?.close();
  });
  ipcMain.on('window:toggle-fullscreen', (event) => {
    if (!isTrustedSender(event) || !mainWindow) return;
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  });
  ipcMain.handle('window:is-maximized', (event) => {
    if (!isTrustedSender(event) || !mainWindow) return false;
    return mainWindow.isMaximized();
  });

  ipcMain.handle('app:info', (event): AppInfo => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return {
      name: 'PanelDeck',
      version: app.getVersion(),
      platform: process.platform,
      isPackaged: app.isPackaged,
      userData: app.getPath('userData'),
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
    };
  });

  ipcMain.handle('settings:get', (event): Settings => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return getSettings();
  });

  ipcMain.handle('settings:set', (event, patch: Partial<Settings>): Settings => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    const previous = getSettings();
    const next = setSettings(patch);
    nativeTheme.themeSource = next.theme;
    if (next.backgroundActivity !== previous.backgroundActivity) {
      // Reload panels so backgroundThrottling takes effect.
      panels.reloadAll(false);
    }
    if (next.highPerformanceGpu !== previous.highPerformanceGpu) {
      void syncGpuPreference(next.highPerformanceGpu, process.execPath, logger);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings:changed', next);
    }
    return next;
  });

  ipcMain.handle('settings:pick-downloads-dir', async (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    const result = await dialog.showOpenDialog(mainWindow as BrowserWindow, {
      title: 'Choose downloads folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return { ok: true, canceled: true };
    return { ok: true, path: result.filePaths[0] };
  });

  ipcMain.handle('workspace:get', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return getWorkspaceData();
  });

  ipcMain.handle('workspace:save', (event, data: WorkspaceData) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return saveWorkspaceData(data);
  });

  ipcMain.handle('workspace:export', async (event): Promise<IpcResult> => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    const result = await dialog.showSaveDialog(mainWindow as BrowserWindow, {
      title: 'Export workspaces',
      defaultPath: 'paneldeck-workspaces.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { ok: true, canceled: true };
    try {
      fs.writeFileSync(
        result.filePath,
        JSON.stringify(
          {
            kind: 'paneldeck-workspaces',
            version: 1,
            exportedAt: new Date().toISOString(),
            data: getWorkspaceData(),
          },
          null,
          2,
        ),
        'utf8',
      );
      return { ok: true };
    } catch (error) {
      logger.error('WORKSPACE', `export failed: ${String(error)}`);
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle('workspace:import', async (event): Promise<IpcResult & { data?: WorkspaceData }> => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    const result = await dialog.showOpenDialog(mainWindow as BrowserWindow, {
      title: 'Import workspaces',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return { ok: true, canceled: true };
    try {
      const raw = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as {
        kind?: string;
        data?: unknown;
      };
      const payload = raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw;
      const merged = mergeImportedWorkspaces(getWorkspaceData(), payload);
      const saved = saveWorkspaceData(merged);
      return { ok: true, data: saved };
    } catch (error) {
      logger.warn('WORKSPACE', `import failed: ${String(error)}`);
      return { ok: false, error: 'invalid' };
    }
  });

  ipcMain.handle('panels:mount', (event, options: { id: string; url: string; zoom: number; desktopMode?: boolean }) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    if (!options || typeof options.id !== 'string') return;
    panels.mount(options);
  });
  ipcMain.handle('panels:unmount', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.unmount(id);
  });
  ipcMain.handle('panels:unmount-all', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.unmountAll();
  });
  ipcMain.handle('panels:navigate', (event, id: string, url: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.navigate(id, url);
  });
  ipcMain.handle('panels:reload', (event, id: string, ignoreCache?: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.reload(id, Boolean(ignoreCache));
  });
  ipcMain.handle('panels:reload-all', (event, ignoreCache?: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.reloadAll(Boolean(ignoreCache));
  });
  ipcMain.handle('panels:stop', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.stop(id);
  });
  ipcMain.handle('panels:back', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.back(id);
  });
  ipcMain.handle('panels:forward', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.forward(id);
  });
  ipcMain.on('panels:set-bounds', (event, items: PanelBounds[]) => {
    if (!isTrustedSender(event) || !Array.isArray(items)) return;
    panels.setBounds(items);
  });
  ipcMain.on('panels:set-visible', (event, ids: string[]) => {
    if (!isTrustedSender(event) || !Array.isArray(ids)) return;
    panels.setVisible(ids);
  });
  ipcMain.handle('panels:set-zoom', (event, id: string, zoom: number) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.setZoom(id, zoom);
  });
  ipcMain.handle('panels:set-muted', (event, id: string, muted: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.setMuted(id, Boolean(muted));
  });
  ipcMain.handle('panels:set-muted-all', (event, muted: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.setMutedAll(Boolean(muted));
  });
  ipcMain.handle('panels:set-desktop-mode', (event, id: string, enabled: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.setDesktopMode(id, Boolean(enabled));
  });
  ipcMain.on('panels:set-overlay', (event, open: boolean) => {
    if (!isTrustedSender(event)) return;
    panels.setOverlay(Boolean(open));
  });
  ipcMain.handle('panels:focus', (event, id: string, focusWebContents?: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.focus(id, Boolean(focusWebContents));
  });
  ipcMain.handle('panels:open-devtools', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    panels.openDevTools(id);
  });
  ipcMain.handle('panels:get-states', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return panels.getStates();
  });
  ipcMain.handle('panels:get-diagnostics', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return panels.getDiagnostics();
  });
  ipcMain.handle('panels:clear-session', async (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await sessions.clear(id);
  });
  ipcMain.handle('panels:clear-cache', async (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await sessions.clearCache(id);
    panels.reload(id, false);
  });

  ipcMain.handle('downloads:list', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return downloads.list();
  });
  ipcMain.handle('downloads:cancel', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    downloads.cancel(id);
  });
  ipcMain.handle('downloads:open-folder', async (event, id?: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await downloads.openFolder(id);
  });
  ipcMain.handle('downloads:clear-finished', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    downloads.clearFinished();
  });

  ipcMain.handle('extensions:list', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return extensions.list();
  });
  ipcMain.handle('extensions:install', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return extensions.installFromDialog();
  });
  ipcMain.handle('extensions:set-enabled', async (event, id: string, enabled: boolean) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await extensions.setEnabled(id, enabled);
  });
  ipcMain.handle('extensions:reload', async (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await extensions.reload(id);
  });
  ipcMain.handle('extensions:remove', async (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await extensions.remove(id);
  });
  ipcMain.handle('extensions:open-folder', async (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    await extensions.openFolder();
  });

  ipcMain.handle('reminders:list', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return reminders.list();
  });
  ipcMain.handle('reminders:save', (event, input) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return reminders.save(input);
  });
  ipcMain.handle('reminders:remove', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return reminders.remove(id);
  });
  ipcMain.handle('reminders:complete', (event, id: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return reminders.complete(id);
  });
  ipcMain.handle('reminders:snooze', (event, id: string, minutes: number) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return reminders.snooze(id, minutes);
  });

  ipcMain.handle('sheet:load', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return spreadsheet.load();
  });
  ipcMain.handle('sheet:save', (event, data: SpreadsheetData) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    spreadsheet.save(data);
  });
  ipcMain.handle('sheet:export-data', (event, content: string, defaultName: string) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return spreadsheet.exportData(content, defaultName);
  });
  ipcMain.handle('sheet:import-data', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return spreadsheet.importData();
  });

  ipcMain.handle('updates:status', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return updater.status();
  });
  ipcMain.handle('updates:check', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return updater.check();
  });
  ipcMain.on('updates:install', (event) => {
    if (!isTrustedSender(event)) return;
    updater.install();
  });

  ipcMain.handle('metrics:get', (event) => {
    if (!isTrustedSender(event)) throw new Error('forbidden');
    return { cpu: 0, memoryMB: Math.round(process.memoryUsage().rss / (1024 * 1024)) };
  });

  ipcMain.on('log:write', (event, level: string, scope: string, message: string) => {
    if (!isTrustedSender(event)) return;
    const safeLevel = ['debug', 'info', 'warn', 'error'].includes(level) ? (level as 'debug' | 'info' | 'warn' | 'error') : 'info';
    logger.log(safeLevel, String(scope).slice(0, 32), String(message).slice(0, 2000));
  });
}

function registerMainWindowShortcuts(win: BrowserWindow): void {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const mod = input.control || input.meta;
    const key = input.key.toLowerCase();
    let action: string | null = null;
    if (key === 'f1') action = 'open-help';
    else if (key === 'f11') action = 'toggle-fullscreen';
    else if (mod && !input.alt) {
      if (/^[1-9]$/.test(key) && !input.shift) action = `select-panel:${key}`;
      else if (key === 'tab') action = input.shift ? 'prev-panel' : 'next-panel';
      else if (key === 'r') action = input.shift ? 'hard-reload' : 'reload';
      else if (key === 'l' && !input.shift) action = 'focus-url';
      else if (key === ',' && !input.shift) action = 'open-settings';
      else if (key === 'z' && input.shift) action = 'toggle-zen';
      else if (key === 'n' && input.shift) action = 'new-account';
      else if (key === 'm' && input.shift) action = 'toggle-mute-all';
      else if (key === 'm' && !input.shift) action = 'toggle-mute';
      else if (key === 'b' && !input.shift) action = 'toggle-sidebar';
      else if (key === 'j') action = 'toggle-downloads';
      else if (key === 'f' && input.shift) action = 'toggle-fullscreen';
      else if (key === '=' || key === '+') action = 'zoom-in';
      else if (key === '-') action = 'zoom-out';
      else if (key === '0') action = 'zoom-reset';
    }
    if (action) {
      event.preventDefault();
      win.webContents.send('app:shortcut', action);
    }
  });
}

async function bootstrap(): Promise<void> {
  await app.whenReady();
  logger = new AppLogger();
  nativeTheme.themeSource = getSettings().theme;
  app.userAgentFallback = chromeUserAgent();
  if (process.platform === 'win32') {
    void syncGpuPreference(getSettings().highPerformanceGpu, process.execPath, logger);
  }

  sessions = new SessionManager(logger);
  downloads = new DownloadManager(logger, () => mainWindow);
  sessions.onCreate((ses, accountId) => downloads.attach(ses, accountId));
  extensions = new ExtensionManager(logger, sessions, () => mainWindow);
  reminders = new ReminderManager(logger, () => mainWindow);
  reminders.start();
  spreadsheet = new SpreadsheetManager(() => mainWindow);
  updater = new UpdateManager(logger, () => mainWindow);
  windowStateFile = 'window-state.json';

  Menu.setApplicationMenu(null);
  registerIpc();
  createWindow();
  if (!mainWindow) return;
  panels = new PanelManager(mainWindow, sessions, logger);
  registerMainWindowShortcuts(mainWindow);
  updater.start();

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    reminders?.stop();
    updater?.stop();
    void sessions?.flushAll();
  });

  process.on('uncaughtException', (error) => {
    logger?.error('main', `uncaught exception: ${error.stack ?? String(error)}`);
  });
  process.on('unhandledRejection', (reason) => {
    logger?.error('main', `unhandled rejection: ${String(reason)}`);
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
  });
}

if (gotLock) {
  void bootstrap().catch((error) => {
    console.error('failed to start PanelDeck', error);
    app.quit();
  });
}

export {};
