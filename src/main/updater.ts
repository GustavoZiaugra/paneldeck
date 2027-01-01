import { spawn } from 'node:child_process';
import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import type { AppLogger } from './store';

const INITIAL_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const INSTALL_DELAY_MS = 150;
const INSTALLER_START_TIMEOUT_MS = 15_000;
const QUIT_AFTER_SPAWN_MS = 250;

export function installerLaunchArgs(): string[] {
  return ['--updated', '/S', '--force-run'];
}

/**
 * Start the NSIS installer and resolve only once the OS has actually created
 * the process. electron-updater 6's NsisUpdater fire-and-forgets this spawn,
 * then quits immediately even when the launch fails, leaving the user with a
 * closed app and no update installed.
 */
export function spawnInstaller(installerPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const child = spawn(installerPath, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    timer = setTimeout(() => {
      finish(new Error('Update installer did not start in time'));
    }, INSTALLER_START_TIMEOUT_MS);
    timer.unref?.();
    child.once('error', (error) => finish(error));
    child.once('spawn', () => {
      child.unref();
      finish();
    });
  });
}

export interface UpdateManagerDeps {
  platform?: NodeJS.Platform;
  spawnInstaller?: (installerPath: string, args: string[]) => Promise<void>;
  quit?: () => void;
}

export class UpdateManager {
  private state: UpdateState;
  private started = false;
  private initialTimer: NodeJS.Timeout | null = null;
  private interval: NodeJS.Timeout | null = null;
  private checking = false;
  private downloadedFile: string | null = null;
  private readonly platform: NodeJS.Platform;
  private readonly launchInstaller: (installerPath: string, args: string[]) => Promise<void>;
  private readonly quitApp: () => void;

  constructor(
    private logger: AppLogger,
    private getWindow: () => BrowserWindow | null,
    deps: UpdateManagerDeps = {},
  ) {
    this.platform = deps.platform ?? process.platform;
    this.launchInstaller = deps.spawnInstaller ?? spawnInstaller;
    this.quitApp = deps.quit ?? (() => app.quit());
    const reason = this.unsupportedReason();
    this.state = reason ? { status: 'unsupported', reason } : { status: 'idle' };
  }

  private unsupportedReason(): string | null {
    if (!app.isPackaged) return 'development';
    if (this.platform === 'darwin') return 'macos-requires-signed-build';
    if (this.platform === 'linux' && !process.env.APPIMAGE) return 'appimage-only';
    if (this.platform !== 'win32' && this.platform !== 'linux') return 'unsupported-platform';
    return null;
  }

  get supported(): boolean {
    return this.state.status !== 'unsupported';
  }

  status(): UpdateState {
    return { ...this.state };
  }

  private setState(next: UpdateState): void {
    this.state = next;
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('updates:event', this.status());
    }
  }

  start(): void {
    if (this.started || !this.supported) return;
    this.started = true;
    autoUpdater.logger = {
      info: (message?: unknown) => this.logger.info('updater', String(message ?? '')),
      warn: (message?: unknown) => this.logger.warn('updater', String(message ?? '')),
      error: (message?: unknown) => this.logger.error('updater', String(message ?? '')),
      debug: (message?: unknown) => this.logger.debug('updater', String(message ?? '')),
    } as unknown as typeof autoUpdater.logger;
    autoUpdater.autoDownload = true;
    // Installation is controlled explicitly by install() so Windows can verify
    // that the installer process started before quitting.
    autoUpdater.autoInstallOnAppQuit = false;

    autoUpdater.on('checking-for-update', () => {
      this.setState({ status: 'checking' });
    });
    autoUpdater.on('update-available', (info) => {
      this.downloadedFile = null;
      this.setState({ status: 'available', version: info.version });
    });
    autoUpdater.on('update-not-available', () => {
      this.checking = false;
      this.downloadedFile = null;
      this.setState({ status: 'not-available' });
    });
    autoUpdater.on('download-progress', (progress) => {
      this.setState({
        status: 'downloading',
        version: this.state.version,
        percent: Math.max(0, Math.min(100, Math.round(progress.percent))),
      });
    });
    autoUpdater.on('update-downloaded', (info) => {
      this.checking = false;
      this.downloadedFile = typeof info?.downloadedFile === 'string' ? info.downloadedFile : null;
      this.logger.info('updater', `update downloaded: ${info.version}`);
      this.setState({ status: 'downloaded', version: info.version, percent: 100 });
    });
    autoUpdater.on('error', (error) => {
      this.checking = false;
      const message = String((error as Error)?.message ?? error);
      this.logger.warn('updater', `error: ${message}`);
      this.setState({ status: 'error', error: message });
    });

    this.initialTimer = setTimeout(() => {
      this.initialTimer = null;
      void this.check();
    }, INITIAL_DELAY_MS);
    this.initialTimer.unref?.();
    this.interval = setInterval(() => void this.check(), CHECK_INTERVAL_MS);
    this.interval.unref?.();
  }

  stop(): void {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  async check(): Promise<UpdateState> {
    if (!this.supported || this.checking) return this.status();
    const status = this.state.status;
    if (status === 'downloading' || status === 'downloaded' || status === 'available' || status === 'installing') {
      return this.status();
    }
    this.checking = true;
    this.setState({ status: 'checking' });
    try {
      await autoUpdater.checkForUpdates();
    } catch (error) {
      this.checking = false;
      const message = String((error as Error)?.message ?? error);
      this.logger.warn('updater', `check failed: ${message}`);
      this.setState({ status: 'error', error: message });
    }
    return this.status();
  }

  install(): void {
    if (this.state.status !== 'downloaded' || !this.state.version) return;
    const version = this.state.version;
    this.setState({ status: 'installing', version, percent: 100 });
    this.logger.info('updater', `installing update and restarting: ${version}`);
    // Small delay so the IPC promise / renderer finishes before quitting.
    setTimeout(() => {
      void this.performInstall(version);
    }, INSTALL_DELAY_MS);
  }

  private async performInstall(version: string): Promise<void> {
    try {
      if (this.platform === 'win32') {
        const installerPath = this.downloadedFile;
        if (!installerPath) {
          throw new Error('Downloaded update installer not found');
        }
        this.logger.info('updater', `starting installer: ${installerPath}`);
        await this.launchInstaller(installerPath, installerLaunchArgs());
        this.logger.info('updater', 'installer started, quitting app');
        setTimeout(() => {
          try {
            this.quitApp();
          } catch (error) {
            const message = String((error as Error)?.message ?? error);
            this.logger.error('updater', `quit failed: ${message}`);
            this.setState({ status: 'error', version, error: message });
          }
        }, QUIT_AFTER_SPAWN_MS);
        return;
      }
      autoUpdater.quitAndInstall(true, true);
    } catch (error) {
      const message = String((error as Error)?.message ?? error);
      this.logger.error('updater', `install failed: ${message}`);
      this.setState({ status: 'error', version, error: message });
    }
  }
}
