import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  AppInfo,
  DownloadRecord,
  ExtensionInfo,
  PanelDiagnostic,
  PanelState,
  Reminder,
  Settings,
  SpreadsheetData,
  UpdateState,
  WorkspaceData,
} from '../shared/types';
import type { IpcResult, PanelDeckApi, PanelBounds } from '../shared/api';

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>;
}

function send(channel: string, ...args: unknown[]): void {
  ipcRenderer.send(channel, ...args);
}

function on<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: PanelDeckApi = {
  windowControls: {
    minimize: () => send('window:minimize'),
    toggleMaximize: () => send('window:toggle-maximize'),
    close: () => send('window:close'),
    toggleFullscreen: () => send('window:toggle-fullscreen'),
    isMaximized: () => invoke<boolean>('window:is-maximized'),
    onMaximizedChanged: (cb) => on<boolean>('window:maximized-changed', cb),
  },
  app: {
    info: () => invoke<AppInfo>('app:info'),
    onShortcut: (cb) => on<string>('app:shortcut', cb),
  },
  settings: {
    get: () => invoke<Settings>('settings:get'),
    set: (patch) => invoke<Settings>('settings:set', patch),
    pickDownloadsDir: () => invoke<IpcResult & { path?: string }>('settings:pick-downloads-dir'),
    onChanged: (cb) => on<Settings>('settings:changed', cb),
  },
  workspace: {
    get: () => invoke<WorkspaceData>('workspace:get'),
    save: (data: WorkspaceData) => invoke<WorkspaceData>('workspace:save', data),
    exportData: () => invoke<IpcResult>('workspace:export'),
    importData: () => invoke<IpcResult & { data?: WorkspaceData }>('workspace:import'),
  },
  panels: {
    mount: (options) => invoke<void>('panels:mount', options),
    unmount: (id) => invoke<void>('panels:unmount', id),
    unmountAll: () => invoke<void>('panels:unmount-all'),
    navigate: (id, url) => invoke<void>('panels:navigate', id, url),
    reload: (id, ignoreCache = false) => invoke<void>('panels:reload', id, ignoreCache),
    reloadAll: (ignoreCache = false) => invoke<void>('panels:reload-all', ignoreCache),
    stop: (id) => invoke<void>('panels:stop', id),
    back: (id) => invoke<void>('panels:back', id),
    forward: (id) => invoke<void>('panels:forward', id),
    setBounds: (items: PanelBounds[]) => send('panels:set-bounds', items),
    setVisible: (ids: string[]) => send('panels:set-visible', ids),
    setZoom: (id, zoom) => invoke<void>('panels:set-zoom', id, zoom),
    setMuted: (id, muted) => invoke<void>('panels:set-muted', id, muted),
    setMutedAll: (muted) => invoke<void>('panels:set-muted-all', muted),
    setDesktopMode: (id, enabled) => invoke<void>('panels:set-desktop-mode', id, enabled),
    setOverlay: (open: boolean) => send('panels:set-overlay', open),
    focus: (id, focusWebContents = false) => invoke<void>('panels:focus', id, focusWebContents),
    openDevTools: (id) => invoke<void>('panels:open-devtools', id),
    getStates: () => invoke<PanelState[]>('panels:get-states'),
    getDiagnostics: () => invoke<PanelDiagnostic[]>('panels:get-diagnostics'),
    clearSession: (id) => invoke<void>('panels:clear-session', id),
    clearCache: (id) => invoke<void>('panels:clear-cache', id),
    onState: (cb) => on<{ id: string; state: PanelState | null }>('panels:state', cb),
    onFocused: (cb) => on<string>('panels:focused', cb),
  },
  downloads: {
    list: () => invoke<DownloadRecord[]>('downloads:list'),
    cancel: (id) => invoke<void>('downloads:cancel', id),
    openFolder: (id) => invoke<void>('downloads:open-folder', id),
    clearFinished: () => invoke<void>('downloads:clear-finished'),
    onUpdated: (cb) => on<DownloadRecord[]>('downloads:updated', cb),
  },
  extensions: {
    list: () => invoke<ExtensionInfo[]>('extensions:list'),
    install: () => invoke<IpcResult>('extensions:install'),
    setEnabled: (id, enabled) => invoke<void>('extensions:set-enabled', id, enabled),
    reload: (id) => invoke<void>('extensions:reload', id),
    remove: (id) => invoke<void>('extensions:remove', id),
    openFolder: () => invoke<void>('extensions:open-folder'),
    onChanged: (cb) => on<ExtensionInfo[]>('extensions:changed', cb),
  },
  reminders: {
    list: () => invoke<Reminder[]>('reminders:list'),
    save: (input) => invoke<Reminder[]>('reminders:save', input),
    remove: (id) => invoke<Reminder[]>('reminders:remove', id),
    complete: (id) => invoke<Reminder[]>('reminders:complete', id),
    snooze: (id, minutes) => invoke<Reminder[]>('reminders:snooze', id, minutes),
    onChanged: (cb) => on<Reminder[]>('reminders:changed', cb),
    onAlert: (cb) => on<Reminder>('reminders:alert', cb),
    onFocus: (cb) => on<string>('reminders:focus', cb),
  },
  sheet: {
    load: () => invoke<SpreadsheetData>('sheet:load'),
    save: (data) => invoke<void>('sheet:save', data),
    exportData: (content, defaultName) =>
      invoke<IpcResult & { path?: string }>('sheet:export-data', content, defaultName),
    importData: () => invoke<IpcResult & { content?: string; name?: string }>('sheet:import-data'),
  },
  metrics: {
    get: () => invoke<{ cpu: number; memoryMB: number }>('metrics:get'),
  },
  updates: {
    status: () => invoke<UpdateState>('updates:status'),
    check: () => invoke<UpdateState>('updates:check'),
    install: () => send('updates:install'),
    onEvent: (cb) => on<UpdateState>('updates:event', cb),
  },
  log: {
    write: (level, scope, message) => send('log:write', level, scope, message),
  },
};

contextBridge.exposeInMainWorld('panelDeck', api);
