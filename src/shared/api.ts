import type {
  Account,
  AppInfo,
  Bookmark,
  DownloadRecord,
  ExtensionInfo,
  PanelDiagnostic,
  PanelState,
  Reminder,
  Settings,
  SheetTab,
  SpreadsheetData,
  UpdateState,
  Workspace,
  WorkspaceData,
} from './types';

export interface PanelBounds {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface IpcResult {
  ok: boolean;
  canceled?: boolean;
  error?: string;
}

export interface PanelDeckApi {
  windowControls: {
    minimize(): void;
    toggleMaximize(): void;
    close(): void;
    toggleFullscreen(): void;
    isMaximized(): Promise<boolean>;
    onMaximizedChanged(cb: (maximized: boolean) => void): () => void;
  };
  app: {
    info(): Promise<AppInfo>;
    onShortcut(cb: (action: string) => void): () => void;
  };
  settings: {
    get(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<Settings>;
    pickDownloadsDir(): Promise<IpcResult & { path?: string }>;
    onChanged(cb: (settings: Settings) => void): () => void;
  };
  workspace: {
    get(): Promise<WorkspaceData>;
    save(data: WorkspaceData): Promise<WorkspaceData>;
    exportData(): Promise<IpcResult>;
    importData(): Promise<IpcResult & { data?: WorkspaceData }>;
  };
  panels: {
    mount(options: { id: string; url: string; zoom: number; desktopMode?: boolean }): Promise<void>;
    unmount(id: string): Promise<void>;
    unmountAll(): Promise<void>;
    navigate(id: string, url: string): Promise<void>;
    reload(id: string, ignoreCache?: boolean): Promise<void>;
    reloadAll(ignoreCache?: boolean): Promise<void>;
    stop(id: string): Promise<void>;
    back(id: string): Promise<void>;
    forward(id: string): Promise<void>;
    setBounds(items: PanelBounds[]): void;
    setVisible(ids: string[]): void;
    setZoom(id: string, zoom: number): Promise<void>;
    setMuted(id: string, muted: boolean): Promise<void>;
    setMutedAll(muted: boolean): Promise<void>;
    setDesktopMode(id: string, enabled: boolean): Promise<void>;
    setOverlay(open: boolean): void;
    focus(id: string, focusWebContents?: boolean): Promise<void>;
    openDevTools(id: string): Promise<void>;
    getStates(): Promise<PanelState[]>;
    getDiagnostics(): Promise<PanelDiagnostic[]>;
    clearSession(id: string): Promise<void>;
    clearCache(id: string): Promise<void>;
    onState(cb: (patch: { id: string; state: PanelState | null }) => void): () => void;
    onFocused(cb: (id: string) => void): () => void;
  };
  downloads: {
    list(): Promise<DownloadRecord[]>;
    cancel(id: string): Promise<void>;
    openFolder(id?: string): Promise<void>;
    clearFinished(): Promise<void>;
    onUpdated(cb: (list: DownloadRecord[]) => void): () => void;
  };
  extensions: {
    list(): Promise<ExtensionInfo[]>;
    install(): Promise<IpcResult>;
    setEnabled(id: string, enabled: boolean): Promise<void>;
    reload(id: string): Promise<void>;
    remove(id: string): Promise<void>;
    openFolder(): Promise<void>;
    onChanged(cb: (list: ExtensionInfo[]) => void): () => void;
  };
  reminders: {
    list(): Promise<Reminder[]>;
    save(input: Partial<Reminder> & { title: string }): Promise<Reminder[]>;
    remove(id: string): Promise<Reminder[]>;
    complete(id: string): Promise<Reminder[]>;
    snooze(id: string, minutes: number): Promise<Reminder[]>;
    onChanged(cb: (list: Reminder[]) => void): () => void;
    onAlert(cb: (reminder: Reminder) => void): () => void;
    onFocus(cb: (id: string) => void): () => void;
  };
  sheet: {
    load(): Promise<SpreadsheetData>;
    save(data: SpreadsheetData): Promise<void>;
    exportData(content: string, defaultName: string): Promise<IpcResult & { path?: string }>;
    importData(): Promise<IpcResult & { content?: string; name?: string }>;
  };
  metrics: {
    get(): Promise<{ cpu: number; memoryMB: number }>;
  };
  updates: {
    status(): Promise<UpdateState>;
    check(): Promise<UpdateState>;
    install(): void;
    onEvent(cb: (state: UpdateState) => void): () => void;
  };
  log: {
    write(level: string, scope: string, message: string): void;
  };
}


