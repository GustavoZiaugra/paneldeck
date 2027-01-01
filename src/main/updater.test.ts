import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  return {
    listeners,
    on: vi.fn((event: string, listener: (...args: unknown[]) => void) => {
      const list = listeners.get(event) ?? [];
      list.push(listener);
      listeners.set(event, list);
    }),
    emit(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? []) listener(...args);
    },
    checkForUpdates: vi.fn(async () => undefined),
    quitAndInstall: vi.fn(),
  };
});

vi.mock('electron', () => ({
  app: { isPackaged: true, quit: vi.fn() },
  BrowserWindow: class {},
}));

vi.mock('electron-updater', () => ({
  autoUpdater: {
    on: mocks.on,
    checkForUpdates: mocks.checkForUpdates,
    quitAndInstall: mocks.quitAndInstall,
    logger: null,
    autoDownload: false,
    autoInstallOnAppQuit: true,
  },
}));

import { autoUpdater } from 'electron-updater';
import type { AppLogger } from './store';
import { UpdateManager, installerLaunchArgs } from './updater';

const logger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
} as unknown as AppLogger;

function createManager(overrides: {
  platform?: NodeJS.Platform;
  spawnInstaller?: (installerPath: string, args: string[]) => Promise<void>;
  quit?: () => void;
} = {}) {
  const win = {
    isDestroyed: () => false,
    webContents: { send: vi.fn() },
  };
  const spawnInstaller = overrides.spawnInstaller ?? vi.fn(async () => undefined);
  const quit = overrides.quit ?? vi.fn();
  const manager = new UpdateManager(logger, () => win as never, {
    platform: overrides.platform ?? 'win32',
    spawnInstaller,
    quit,
  });
  return { manager, spawnInstaller, quit, win };
}

function emitUpdateDownloaded(version = '0.1.4', downloadedFile: string | null = 'C:\\updates\\PanelDeck.exe') {
  mocks.emit('update-downloaded', { version, downloadedFile: downloadedFile ?? undefined });
}

describe('UpdateManager', () => {
  beforeEach(() => {
    mocks.listeners.clear();
    mocks.on.mockClear();
    mocks.checkForUpdates.mockClear();
    mocks.quitAndInstall.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('disables uncontrolled install-on-quit and tracks download states', () => {
    const { manager, win } = createManager();
    manager.start();
    expect((autoUpdater as unknown as { autoInstallOnAppQuit: boolean }).autoInstallOnAppQuit).toBe(false);

    mocks.emit('update-available', { version: '0.1.4' });
    expect(manager.status()).toEqual({ status: 'available', version: '0.1.4' });

    mocks.emit('download-progress', { percent: 42.6 });
    expect(manager.status()).toEqual({ status: 'downloading', version: '0.1.4', percent: 43 });

    emitUpdateDownloaded();
    expect(manager.status()).toEqual({ status: 'downloaded', version: '0.1.4', percent: 100 });
    expect(win.webContents.send).toHaveBeenLastCalledWith('updates:event', {
      status: 'downloaded',
      version: '0.1.4',
      percent: 100,
    });
    manager.stop();
  });

  it('starts the Windows installer with silent/force-run flags before quitting', async () => {
    const { manager, spawnInstaller, quit } = createManager();
    manager.start();
    mocks.emit('update-available', { version: '0.1.4' });
    emitUpdateDownloaded();

    manager.install();
    expect(manager.status()).toEqual({ status: 'installing', version: '0.1.4', percent: 100 });

    await vi.advanceTimersByTimeAsync(150);
    expect(spawnInstaller).toHaveBeenCalledTimes(1);
    expect(spawnInstaller).toHaveBeenCalledWith('C:\\updates\\PanelDeck.exe', installerLaunchArgs());
    expect(installerLaunchArgs()).toEqual(['--updated', '/S', '--force-run']);
    expect(mocks.quitAndInstall).not.toHaveBeenCalled();
    expect(quit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(250);
    expect(quit).toHaveBeenCalledTimes(1);
    manager.stop();
  });

  it('reports an install error and stays open when the installer cannot start', async () => {
    const spawnInstaller = vi.fn(async () => {
      throw new Error('EACCES');
    });
    const { manager, quit } = createManager({ spawnInstaller });
    manager.start();
    emitUpdateDownloaded();

    manager.install();
    await vi.advanceTimersByTimeAsync(150);

    expect(manager.status()).toEqual({ status: 'error', version: '0.1.4', error: 'EACCES' });
    expect(quit).not.toHaveBeenCalled();
    manager.stop();
  });

  it('reports an install error when the downloaded installer path is missing', async () => {
    const { manager, spawnInstaller } = createManager();
    manager.start();
    emitUpdateDownloaded('0.1.4', null);

    manager.install();
    await vi.advanceTimersByTimeAsync(150);

    expect(spawnInstaller).not.toHaveBeenCalled();
    expect(manager.status()).toEqual({
      status: 'error',
      version: '0.1.4',
      error: 'Downloaded update installer not found',
    });
    manager.stop();
  });

  it('uses electron-updater quitAndInstall on Linux AppImage', async () => {
    vi.stubEnv('APPIMAGE', '/home/user/PanelDeck.AppImage');
    const { manager, spawnInstaller } = createManager({ platform: 'linux' });
    manager.start();
    emitUpdateDownloaded();

    manager.install();
    await vi.advanceTimersByTimeAsync(150);

    expect(spawnInstaller).not.toHaveBeenCalled();
    expect(mocks.quitAndInstall).toHaveBeenCalledWith(true, true);
    manager.stop();
  });

  it('ignores install clicks unless an update has been downloaded', async () => {
    const { manager, spawnInstaller } = createManager();
    manager.start();
    mocks.emit('update-available', { version: '0.1.4' });
    manager.install();
    await vi.advanceTimersByTimeAsync(500);

    expect(manager.status().status).toBe('available');
    expect(spawnInstaller).not.toHaveBeenCalled();
    manager.stop();
  });

  it('reports unsupported platforms', () => {
    const { manager } = createManager({ platform: 'darwin' });
    expect(manager.status()).toEqual({ status: 'unsupported', reason: 'macos-requires-signed-build' });
    expect(manager.supported).toBe(false);
  });
});
