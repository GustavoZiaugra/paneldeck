import {
  BrowserWindow,
  Menu,
  WebContentsView,
  ipcMain,
  type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import type { PanelDiagnostic, PanelState } from '../shared/types';
import type { PanelBounds } from '../shared/api';
import type { SessionManager } from './sessions';
import type { AppLogger } from './store';
import { getSettings, liteConfigOf } from './settings';
import { isAllowedNavigationUrl } from '../shared/url';

const DESKTOP_WIDTH = 1280;

interface Entry {
  id: string;
  view: WebContentsView;
  state: PanelState;
  bounds: PanelBounds;
  visibleRequested: boolean;
  shown: boolean;
  crashCount: number;
}

function navigationFlags(webContents: Electron.WebContents): { canGoBack: boolean; canGoForward: boolean } {
  const history = (
    webContents as unknown as {
      navigationHistory?: { canGoBack?(): boolean; canGoForward?(): boolean };
    }
  ).navigationHistory;
  if (history?.canGoBack && history.canGoForward) {
    return { canGoBack: history.canGoBack(), canGoForward: history.canGoForward() };
  }
  const legacy = webContents as unknown as { canGoBack?(): boolean; canGoForward?(): boolean };
  return {
    canGoBack: legacy.canGoBack?.() ?? false,
    canGoForward: legacy.canGoForward?.() ?? false,
  };
}

export class PanelManager {
  private entries = new Map<string, Entry>();
  private pendingBounds = new Map<string, PanelBounds>();
  private visibleIds = new Set<string>();
  private overlayOpen = false;
  private activeId: string | null = null;
  private topId: string | null = null;
  private shortcutTargets = new Set<number>();
  private readonly liteDefaults = { reduceMotion: false, fpsCap: 0, hiddenFpsCap: 0, resolution: 1 };

  constructor(
    private win: BrowserWindow,
    private sessions: SessionManager,
    private logger: AppLogger,
  ) {
    ipcMain.on('panels:lite-config', (event) => {
      const owned = this.shortcutTargets.has(event.sender.id);
      event.returnValue = owned ? liteConfigOf(getSettings()) : this.liteDefaults;
    });
    ipcMain.on('panels:interacted', (event) => {
      const entry = [...this.entries.values()].find(
        (candidate) => candidate.view.webContents.id === event.sender.id,
      );
      if (!entry) return;
      this.markActive(entry.id);
      // On Windows a click inside an unfocused WebContentsView does not always
      // hand keyboard focus to that view. Explicitly focus its web contents so
      // typing goes to the panel the user clicked, not to the first one.
      try {
        if (!entry.view.webContents.isDestroyed() && !entry.view.webContents.isFocused()) {
          entry.view.webContents.focus();
        }
      } catch {
        /* ignore */
      }
    });
  }

  private blankState(id: string, zoom: number, desktopMode: boolean): PanelState {
    return {
      id,
      mounted: true,
      url: '',
      title: '',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      muted: false,
      audible: false,
      zoom,
      crashed: false,
      errorCode: null,
      errorDescription: null,
      desktopMode,
      openedAt: Date.now(),
    };
  }

  private emitState(id: string, state: PanelState | null): void {
    if (this.win.isDestroyed()) return;
    this.win.webContents.send('panels:state', { id, state });
  }

  private patch(id: string, changes: Partial<PanelState>): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.state = { ...entry.state, ...changes };
    this.emitState(id, entry.state);
  }

  private markActive(id: string): void {
    if (!this.entries.has(id) || this.activeId === id) return;
    this.activeId = id;
    if (!this.win.isDestroyed()) {
      this.win.webContents.send('panels:focused', id);
    }
  }

  /**
   * Mark a panel as active. Only re-orders native child views when explicitly
   * requested (sidebar, header, shortcut); interaction events coming from the
   * page itself must never re-add the WebContentsView, or Windows loses the
   * keyboard focus of the input the user just clicked into.
   */
  private activate(id: string, focusWebContents: boolean, raise = true): void {
    if (!this.entries.has(id)) return;
    this.markActive(id);
    if (raise && this.topId !== id) this.bringToFront(id);
    if (focusWebContents) {
      try {
        this.entries.get(id)?.view.webContents.focus();
      } catch {
        /* ignore */
      }
    }
  }

  private bringToFront(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || this.win.isDestroyed() || this.topId === id) return;
    try {
      this.win.contentView.removeChildView(entry.view);
      this.win.contentView.addChildView(entry.view);
      this.topId = id;
    } catch {
      /* ignore */
    }
  }

  mount(options: { id: string; url: string; zoom: number; desktopMode?: boolean }): void {
    const { id } = options;
    if (this.entries.has(id)) return;
    const settings = getSettings();
    const ses = this.sessions.get(id);
    const zoom = Number.isFinite(options.zoom) && options.zoom > 0 ? options.zoom : 1;

    const view = new WebContentsView({
      webPreferences: {
        partition: this.sessions.partitionOf(id),
        preload: path.join(__dirname, '../preload/panel.js'),
        backgroundThrottling: settings.backgroundActivity === 'efficient',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    view.setBackgroundColor('#0b1220');

    const state = this.blankState(id, zoom, Boolean(options.desktopMode));
    const entry: Entry = {
      id,
      view,
      state,
      bounds: { id, x: 0, y: 0, width: 0, height: 0 },
      visibleRequested: true,
      shown: false,
      crashCount: 0,
    };
    this.entries.set(id, entry);
    this.shortcutTargets.add(view.webContents.id);
    this.win.contentView.addChildView(view);
    this.topId = id;
    view.setVisible(false);

    const pending = this.pendingBounds.get(id);
    if (pending) {
      this.pendingBounds.delete(id);
      entry.bounds = pending;
      view.setBounds({
        x: Math.round(pending.x),
        y: Math.round(pending.y),
        width: Math.max(0, Math.round(pending.width)),
        height: Math.max(0, Math.round(pending.height)),
      });
    } else {
      view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
    }

    this.wire(entry);
    this.applyViewport(id);
    this.logger.info('PANEL', `[account=${id}] mounted partition=${this.sessions.partitionOf(id)}`);
    if (options.url && isAllowedNavigationUrl(options.url)) {
      state.url = options.url;
      state.loading = true;
      view.webContents.loadURL(options.url).catch((error) => {
        if (!this.entries.has(id) || entry.state.crashed) return;
        this.patch(id, {
          loading: false,
          errorCode: -2,
          errorDescription: String(error?.message ?? error),
        });
      });
    }
    // Preload may ask for lite config in a synchronous IPC while the view starts.
    this.emitState(id, { ...entry.state });
    this.applyVisibility(entry);
    this.activate(id, false, false);
    void ses;
  }

  private wire(entry: Entry): void {
    const { id, view } = entry;
    const wc = view.webContents;

    wc.on('did-start-loading', () => this.patch(id, { loading: true }));
    wc.on('did-stop-loading', () => {
      const currentUrl = wc.getURL();
      this.patch(id, {
        loading: false,
        ...navigationFlags(wc),
        ...(currentUrl ? { url: currentUrl } : {}),
      });
    });
    wc.on('did-navigate', (_event, url) => {
      this.patch(id, { url, ...navigationFlags(wc) });
    });
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) this.patch(id, { url, ...navigationFlags(wc) });
    });
    wc.on('page-title-updated', (_event, title) => this.patch(id, { title }));
    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      this.patch(id, {
        loading: false,
        errorCode,
        errorDescription,
        ...(validatedURL ? { url: validatedURL } : {}),
      });
    });
    wc.on('render-process-gone', (_event, details) => {
      entry.crashCount += 1;
      this.patch(id, {
        crashed: true,
        loading: false,
        errorDescription: details.reason ?? 'crashed',
      });
      this.applyVisibility(entry);
    });
    const mediaEvents = wc as unknown as {
      on(event: string, listener: (...args: unknown[]) => void): void;
    };
    mediaEvents.on('audio-state-changed', (...args: unknown[]) => {
      const audible = Boolean(args[1]);
      this.patch(id, { audible });
    });

    wc.on('before-input-event', (event, input) => {
      this.markActive(id);
      const action = this.shortcutFromInput(input);
      if (action) {
        event.preventDefault();
        if (!this.win.isDestroyed()) this.win.webContents.send('app:shortcut', action);
      }
    });

    wc.setWindowOpenHandler(() => ({
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 1024,
        height: 720,
        autoHideMenuBar: true,
        webPreferences: {
          partition: this.sessions.partitionOf(id),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    }));

    wc.on('context-menu', (_event, params) => {
      const template: MenuItemConstructorOptions[] = [];
      if (params.isEditable) {
        template.push(
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
          { type: 'separator' },
        );
      } else if (params.selectionText) {
        template.push({ role: 'copy' }, { type: 'separator' });
      }
      template.push(
        {
          label: 'Back',
          enabled: entry.state.canGoBack,
          click: () => this.back(id),
        },
        {
          label: 'Forward',
          enabled: entry.state.canGoForward,
          click: () => this.forward(id),
        },
        { label: 'Reload', click: () => this.reload(id, false) },
        { type: 'separator' },
        {
          label: 'Inspect element',
          click: () => {
            try {
              wc.inspectElement(params.x, params.y);
            } catch {
              /* ignore */
            }
          },
        },
      );
      Menu.buildFromTemplate(template).popup({ window: this.win });
    });
  }

  private shortcutFromInput(input: {
    type: string;
    key: string;
    control: boolean;
    meta: boolean;
    shift: boolean;
    alt: boolean;
  }): string | null {
    if (input.type !== 'keyDown') return null;
    const mod = input.control || input.meta;
    const key = input.key.toLowerCase();
    if (key === 'f1') return 'open-help';
    if (key === 'f11') return 'toggle-fullscreen';
    if (mod && !input.alt) {
      if (/^[1-9]$/.test(key) && !input.shift) return `select-panel:${key}`;
      if (key === 'tab') return input.shift ? 'prev-panel' : 'next-panel';
      if (key === 'r') return input.shift ? 'hard-reload' : 'reload';
      if (key === 'l' && !input.shift) return 'focus-url';
      if (key === ',' && !input.shift) return 'open-settings';
      if (key === 'z' && input.shift) return 'toggle-zen';
      if (key === 'n' && input.shift) return 'new-account';
      if (key === 'm' && input.shift) return 'toggle-mute-all';
      if (key === 'm' && !input.shift) return 'toggle-mute';
      if (key === 'j') return 'toggle-downloads';
      if (key === 'b' && !input.shift) return 'toggle-sidebar';
      if (key === 'f' && input.shift) return 'toggle-fullscreen';
      if (key === '=' || key === '+') return 'zoom-in';
      if (key === '-') return 'zoom-out';
      if (key === '0') return 'zoom-reset';
    }
    return null;
  }

  unmount(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.entries.delete(id);
    this.visibleIds.delete(id);
    this.pendingBounds.delete(id);
    this.shortcutTargets.delete(entry.view.webContents.id);
    if (this.topId === id) this.topId = null;
    try {
      this.win.contentView.removeChildView(entry.view);
    } catch {
      /* ignore */
    }
    try {
      if (!entry.view.webContents.isDestroyed()) entry.view.webContents.close();
    } catch {
      /* ignore */
    }
    if (this.activeId === id) {
      this.activeId = null;
      const next = this.entries.keys().next();
      if (!next.done) this.activate(next.value, false);
    }
    this.emitState(id, null);
    this.logger.info('PANEL', `[account=${id}] unmounted`);
  }

  unmountAll(): void {
    for (const id of [...this.entries.keys()]) this.unmount(id);
  }

  navigate(id: string, url: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    if (!isAllowedNavigationUrl(url)) return;
    this.patch(id, {
      url,
      loading: true,
      errorCode: null,
      errorDescription: null,
      crashed: false,
      desktopMode: entry.state.desktopMode,
    });
    entry.view.webContents.loadURL(url).catch((error) => {
      if (!this.entries.has(id)) return;
      if (String(error?.code ?? error).includes('ERR_ABORTED')) return;
      this.patch(id, {
        loading: false,
        errorCode: -2,
        errorDescription: String(error?.message ?? error),
      });
    });
  }

  reload(id: string, ignoreCache = false): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    this.patch(id, { loading: true, errorCode: null, errorDescription: null, crashed: false });
    try {
      if (ignoreCache) entry.view.webContents.reloadIgnoringCache();
      else entry.view.webContents.reload();
    } catch (error) {
      this.patch(id, { loading: false, errorCode: -2, errorDescription: String(error) });
    }
  }

  reloadAll(ignoreCache = false): void {
    for (const id of this.entries.keys()) this.reload(id, ignoreCache);
  }

  stop(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    try {
      entry.view.webContents.stop();
      this.patch(id, { loading: false });
    } catch {
      /* ignore */
    }
  }

  back(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    const history = (entry.view.webContents as unknown as { navigationHistory?: { canGoBack(): boolean; goBack(): void } }).navigationHistory;
    if (history?.canGoBack()) history.goBack();
  }

  forward(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    const history = (entry.view.webContents as unknown as { navigationHistory?: { canGoForward(): boolean; goForward(): void } }).navigationHistory;
    if (history?.canGoForward()) history.goForward();
  }

  setBounds(items: PanelBounds[]): void {
    for (const item of items) {
      const bounds: PanelBounds = {
        id: item.id,
        x: Math.round(item.x),
        y: Math.round(item.y),
        width: Math.max(0, Math.round(item.width)),
        height: Math.max(0, Math.round(item.height)),
      };
      const entry = this.entries.get(item.id);
      if (!entry) {
        this.pendingBounds.set(item.id, bounds);
        continue;
      }
      if (entry.view.webContents.isDestroyed()) continue;
      const changed =
        entry.bounds.x !== bounds.x ||
        entry.bounds.y !== bounds.y ||
        entry.bounds.width !== bounds.width ||
        entry.bounds.height !== bounds.height;
      entry.bounds = bounds;
      entry.view.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
      if (changed && entry.state.desktopMode) this.applyViewport(entry.id);
      this.applyVisibility(entry);
    }
  }

  setVisible(ids: string[]): void {
    this.visibleIds = new Set(ids);
    for (const entry of this.entries.values()) this.applyVisibility(entry);
  }

  setOverlay(open: boolean): void {
    this.overlayOpen = open;
    for (const entry of this.entries.values()) this.applyVisibility(entry);
  }

  private applyVisibility(entry: Entry): void {
    const shouldShow =
      !this.overlayOpen &&
      this.visibleIds.has(entry.id) &&
      entry.bounds.width > 1 &&
      entry.bounds.height > 1 &&
      !entry.state.crashed &&
      entry.state.errorCode === null;
    if (entry.shown === shouldShow) return;
    entry.shown = shouldShow;
    try {
      entry.view.setVisible(shouldShow);
    } catch {
      /* ignore */
    }
    try {
      if (!entry.view.webContents.isDestroyed()) {
        void entry.view.webContents
          .executeJavaScript(
            `window.__oidPanelHidden = ${shouldShow ? 'false' : 'true'}; window.dispatchEvent(new Event('oid-visibility-change'));`,
          )
          .catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
  }

  setZoom(id: string, zoom: number): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    const clamped = Math.min(2, Math.max(0.5, Number(zoom) || 1));
    this.patch(id, { zoom: clamped });
    this.applyViewport(id);
  }

  setDesktopMode(id: string, enabled: boolean): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.patch(id, { desktopMode: enabled });
    this.applyViewport(id);
  }

  private applyViewport(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    const wc = entry.view.webContents;
    if (wc.isDestroyed()) return;
    try {
      if (!entry.state.desktopMode) {
        wc.disableDeviceEmulation();
        wc.setZoomFactor(entry.state.zoom);
        return;
      }
      const { width, height } = entry.bounds;
      if (width <= 0 || height <= 0) return;
      const scale = Math.min(Math.min(1, entry.state.zoom), width / DESKTOP_WIDTH);
      const size = { width: Math.ceil(width / scale), height: Math.ceil(height / scale) };
      wc.setZoomFactor(entry.state.zoom > 1 ? entry.state.zoom : 1);
      wc.enableDeviceEmulation({
        screenPosition: 'desktop',
        screenSize: size,
        viewSize: size,
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 0,
        scale,
      });
    } catch (error) {
      this.logger.warn('PANEL', `[account=${id}] viewport failed: ${String(error)}`);
    }
  }

  setMuted(id: string, muted: boolean): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    entry.view.webContents.setAudioMuted(muted);
    this.patch(id, { muted });
  }

  setMutedAll(muted: boolean): void {
    for (const id of [...this.entries.keys()]) this.setMuted(id, muted);
  }

  focus(id: string, focusWebContents = false): void {
    this.activate(id, focusWebContents);
  }

  openDevTools(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    entry.view.webContents.openDevTools({ mode: 'detach' });
  }

  getStates(): PanelState[] {
    return [...this.entries.values()].map((entry) => ({ ...entry.state }));
  }

  getDiagnostics(): PanelDiagnostic[] {
    return [...this.entries.values()].map((entry) => ({
      id: entry.id,
      url: entry.state.url,
      title: entry.state.title,
      state: { ...entry.state },
      bounds: {
        x: entry.bounds.x,
        y: entry.bounds.y,
        width: entry.bounds.width,
        height: entry.bounds.height,
      },
      visible: entry.shown,
      focused: this.activeId === entry.id,
      session: this.sessions.partitionOf(entry.id),
      crashCount: entry.crashCount,
    }));
  }

  closeAll(): void {
    this.unmountAll();
  }
}
