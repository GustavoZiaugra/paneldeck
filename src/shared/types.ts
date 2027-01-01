export type LayoutKind = 'grid' | 'single' | 'cols' | 'rows' | 'free';

export const LAYOUTS: LayoutKind[] = ['grid', 'single', 'cols', 'rows', 'free'];

export interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Workspace {
  id: string;
  name: string;
  color: string;
  icon: string;
  order: number;
  layout: LayoutKind;
  defaultUrl: string;
  ratios: { col: number; row: number };
  free: Record<string, FreeRect>;
  activeAccountId: string | null;
}

export interface Account {
  id: string;
  workspaceId: string;
  name: string;
  color: string;
  url: string;
  order: number;
  open: boolean;
  zoom: number;
  desktopMode: boolean;
}

export interface Bookmark {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface WorkspaceData {
  workspaces: Workspace[];
  accounts: Account[];
  bookmarks: Bookmark[];
  activeWorkspaceId: string;
}

export type LanguageSetting = 'system' | 'en-US' | 'pt-BR' | 'es-ES';
export type BackgroundActivity = 'all' | 'balanced' | 'efficient';

export interface Settings {
  theme: 'dark' | 'light';
  language: LanguageSetting;
  homeUrl: string;
  defaultZoom: number;
  defaultLayout: LayoutKind;
  launchOnStartup: boolean;
  restoreSession: boolean;
  highPerformanceGpu: boolean;
  backgroundActivity: BackgroundActivity;
  liteReduceMotion: boolean;
  liteFpsCap: number;
  liteHiddenFpsCap: number;
  liteResolution: number;
  downloadsDir: string;
  askDownloadDir: boolean;
  sidebarCollapsed: boolean;
  developerDiagnostics: boolean;
  zenMode: boolean;
  zenAutoReveal: boolean;
}

export interface PanelState {
  id: string;
  mounted: boolean;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  muted: boolean;
  audible: boolean;
  zoom: number;
  crashed: boolean;
  errorCode: number | null;
  errorDescription: string | null;
  desktopMode: boolean;
  openedAt: number;
}

export interface PanelDiagnostic {
  id: string;
  url: string;
  title: string;
  state: PanelState;
  bounds: { x: number; y: number; width: number; height: number } | null;
  visible: boolean;
  focused: boolean;
  session: string;
  crashCount: number;
}

export interface DownloadRecord {
  id: string;
  accountId: string;
  filename: string;
  url: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  startedAt: number;
}

export interface ExtensionInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  error: string | null;
  loadedSessions: number;
  totalSessions: number;
}

export type RepeatType = 'none' | 'daily' | 'weekly' | 'weekdays' | 'interval';
export type ReminderPriority = 'low' | 'normal' | 'high';

export interface ReminderRepeat {
  type: RepeatType;
  intervalMinutes?: number;
  daysOfWeek?: number[];
}

export interface Reminder {
  id: string;
  title: string;
  notes: string;
  accountId: string | null;
  priority: ReminderPriority;
  nextAt: number;
  repeat: ReminderRepeat;
  sound: boolean;
  createdAt: number;
  completedAt: number | null;
  lastNotifiedFor: number | null;
}

export interface SheetTab {
  id: string;
  name: string;
  cells: Record<string, string>;
}

export interface SpreadsheetData {
  sheets: SheetTab[];
  activeSheetId: string;
}

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
  isPackaged: boolean;
  userData: string;
  versions: {
    electron: string;
    chrome: string;
    node: string;
  };
}

export interface LiteConfig {
  reduceMotion: boolean;
  fpsCap: number;
  hiddenFpsCap: number;
  resolution: number;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'not-available'
  | 'error'
  | 'unsupported';

export interface UpdateState {
  status: UpdateStatus;
  version?: string;
  percent?: number;
  error?: string;
  reason?: string;
}
