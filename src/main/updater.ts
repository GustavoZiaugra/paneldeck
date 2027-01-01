import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import type { AppLogger } from './store';

const INITIAL_DELAY_MS = 10_000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export class UpdateManager {
  private state: UpdateState;
  private started = false;
  private initialTimer: NodeJS.Timeout | null = null;
  private interval: NodeJS.Timeout | null = null;
  private checking = false;

  constructor(
    private logger: AppLogger,
    private getWindow: () => BrowserWindow | null,
  ) {
    const reason = this.unsupportedReason();
    this.state = reason ? { status: 'unsupported', reason } : { status: 'idle' };
  }

  private unsupportedReason(): string | null {
    if (!app.isPackaged) return 'development';
    if (process.platform === 'darwin') return 'macos-requires-signed-build';
    if (process.platform === 'linux' && !process.env.APPIMAGE) return 'appimage-only';
    if (process.platform !== 'win32' && process.platform !== 'linux') return 'unsupported-platform';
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
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      this.setState({ status: 'checking' });
    });
    autoUpdater.on('update-available', (info) => {
      this.setState({ status: 'available', version: info.version });
    });
    autoUpdater.on('update-not-available', () => {
      this.checking = false;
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
    if (status === 'downloading' || status === 'downloaded' || status === 'available') {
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
    if (this.state.status !== 'downloaded') return;
    this.logger.info('updater', 'installing update and restarting');
    // Small delay so the IPC promise / renderer finishes before quitting.
    setTimeout(() => {
      try {
        autoUpdater.quitAndInstall(true, true);
      } catch (error) {
        this.logger.error('updater', `quitAndInstall failed: ${String(error)}`);
        this.setState({ status: 'error', error: String(error) });
      }
    }, 150);
  }
}
