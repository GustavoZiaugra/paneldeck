import { app } from 'electron';
import type { BackgroundActivity, LanguageSetting, LayoutKind, Settings } from '../shared/types';
import { LAYOUTS } from '../shared/types';
import { JsonStore } from './store';

export const DEFAULT_HOME_URL = 'https://duckduckgo.com/';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  language: 'system',
  homeUrl: DEFAULT_HOME_URL,
  defaultZoom: 1,
  defaultLayout: 'grid',
  launchOnStartup: false,
  restoreSession: true,
  highPerformanceGpu: true,
  backgroundActivity: 'all',
  liteReduceMotion: false,
  liteFpsCap: 0,
  liteHiddenFpsCap: 0,
  liteResolution: 1,
  downloadsDir: '',
  askDownloadDir: false,
  sidebarCollapsed: false,
  developerDiagnostics: false,
  zenMode: false,
  zenAutoReveal: true,
};

const ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const FPS_CAPS = [0, 10, 20, 30];
const RESOLUTIONS = [0.5, 0.75, 1];
const BACKGROUND: BackgroundActivity[] = ['all', 'balanced', 'efficient'];
const LANGUAGES: LanguageSetting[] = ['system', 'en-US', 'pt-BR', 'es-ES'];

function closest(value: unknown, allowed: number[], fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return allowed.reduce((best, candidate) =>
    Math.abs(candidate - num) < Math.abs(best - num) ? candidate : best,
  );
}

export function normalizeSettings(raw: unknown): Settings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const settings: Settings = { ...DEFAULT_SETTINGS };
  if (input.theme === 'dark' || input.theme === 'light') settings.theme = input.theme;
  if (input.language && LANGUAGES.includes(input.language)) settings.language = input.language;
  if (typeof input.homeUrl === 'string' && input.homeUrl.trim()) settings.homeUrl = input.homeUrl.trim();
  settings.defaultZoom = closest(input.defaultZoom, ZOOMS, 1);
  if (input.defaultLayout && LAYOUTS.includes(input.defaultLayout)) settings.defaultLayout = input.defaultLayout as LayoutKind;
  settings.launchOnStartup = Boolean(input.launchOnStartup);
  settings.restoreSession = input.restoreSession !== false;
  settings.highPerformanceGpu = input.highPerformanceGpu !== false;
  if (input.backgroundActivity && BACKGROUND.includes(input.backgroundActivity)) settings.backgroundActivity = input.backgroundActivity;
  settings.liteReduceMotion = Boolean(input.liteReduceMotion);
  settings.liteFpsCap = closest(input.liteFpsCap, FPS_CAPS, 0);
  settings.liteHiddenFpsCap = closest(input.liteHiddenFpsCap, FPS_CAPS, 0);
  settings.liteResolution = closest(input.liteResolution, RESOLUTIONS, 1);
  settings.downloadsDir = typeof input.downloadsDir === 'string' ? input.downloadsDir : '';
  settings.askDownloadDir = Boolean(input.askDownloadDir);
  settings.sidebarCollapsed = Boolean(input.sidebarCollapsed);
  settings.developerDiagnostics = Boolean(input.developerDiagnostics);
  settings.zenMode = Boolean(input.zenMode);
  settings.zenAutoReveal = input.zenAutoReveal !== false;
  return settings;
}

let store: JsonStore<Settings> | null = null;

export function settingsStore(): JsonStore<Settings> {
  if (!store) {
    store = new JsonStore<Settings>('settings.json', () => ({ ...DEFAULT_SETTINGS }), normalizeSettings);
  }
  return store;
}

export function getSettings(): Settings {
  return settingsStore().get();
}

export function setSettings(patch: Partial<Settings>): Settings {
  const current = getSettings();
  const next = normalizeSettings({ ...current, ...patch });
  const saved = settingsStore().set(next);
  try {
    app.setLoginItemSettings({ openAtLogin: saved.launchOnStartup });
  } catch {
    /* not supported on this platform */
  }
  return saved;
}

export function liteConfigOf(settings: Settings) {
  return {
    reduceMotion: settings.liteReduceMotion,
    fpsCap: settings.liteFpsCap,
    hiddenFpsCap: settings.liteHiddenFpsCap,
    resolution: settings.liteResolution,
  };
}
