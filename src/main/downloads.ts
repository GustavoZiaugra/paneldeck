import { app, BrowserWindow, DownloadItem, Session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { DownloadRecord } from '../shared/types';
import { getSettings } from './settings';
import type { AppLogger } from './store';

export class DownloadManager {
  private records = new Map<string, DownloadRecord>();
  private items = new Map<string, DownloadItem>();
  private counter = 0;
  private emitTimer: NodeJS.Timeout | null = null;

  constructor(
    private logger: AppLogger,
    private getWindow: () => BrowserWindow | null,
  ) {}

  attach(ses: Session, accountId: string): void {
    ses.on('will-download', (_event, item) => {
      const id = `dl-${++this.counter}`;
      const settings = getSettings();
      if (settings.askDownloadDir) {
        try {
          item.setSaveDialogOptions({
            defaultPath: settings.downloadsDir
              ? path.join(settings.downloadsDir, item.getFilename())
              : undefined,
          });
        } catch {
          /* ignore */
        }
      } else if (settings.downloadsDir) {
        try {
          fs.mkdirSync(settings.downloadsDir, { recursive: true });
          item.setSavePath(path.join(settings.downloadsDir, item.getFilename()));
        } catch (error) {
          this.logger.warn('DOWNLOAD', `failed to apply downloads dir: ${String(error)}`);
        }
      }
      const record: DownloadRecord = {
        id,
        accountId,
        filename: item.getFilename(),
        url: item.getURL(),
        savePath: item.getSavePath(),
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        state: 'progressing',
        startedAt: Date.now(),
      };
      this.records.set(id, record);
      this.items.set(id, item);
      this.logger.info('DOWNLOAD', `[account=${accountId}] started ${record.filename}`);
      this.scheduleEmit();

      item.on('updated', (_updateEvent, state) => {
        const current = this.records.get(id);
        if (!current) return;
        current.receivedBytes = item.getReceivedBytes();
        current.totalBytes = item.getTotalBytes();
        current.savePath = item.getSavePath();
        current.state = state === 'interrupted' ? 'interrupted' : 'progressing';
        this.scheduleEmit();
      });

      item.once('done', (_doneEvent, state) => {
        const current = this.records.get(id);
        if (!current) return;
        current.receivedBytes = item.getReceivedBytes();
        current.totalBytes = item.getTotalBytes();
        current.savePath = item.getSavePath();
        current.state = state === 'completed' ? 'completed' : state === 'cancelled' ? 'cancelled' : 'interrupted';
        this.scheduleEmit();
        this.logger.info('DOWNLOAD', `[account=${accountId}] ${current.state} ${current.filename}`);
      });
    });
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.emit();
    }, 150);
  }

  private emit(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('downloads:updated', this.list());
  }

  list(): DownloadRecord[] {
    return [...this.records.values()].map((record) => ({ ...record }));
  }

  cancel(id: string): void {
    try {
      this.items.get(id)?.cancel();
    } catch {
      /* ignore */
    }
  }

  async openFolder(id?: string): Promise<void> {
    if (id) {
      const record = this.records.get(id);
      if (record?.savePath) {
        shell.showItemInFolder(record.savePath);
        return;
      }
    }
    const dir = getSettings().downloadsDir || app.getPath('downloads');
    await shell.openPath(dir);
  }

  clearFinished(): void {
    for (const [id, record] of this.records) {
      if (record.state !== 'progressing') {
        this.records.delete(id);
        this.items.delete(id);
      }
    }
    this.emit();
  }
}
