import { BrowserWindow, Session, app, dialog, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ExtensionInfo } from '../shared/types';
import type { IpcResult } from '../shared/api';
import type { SessionManager } from './sessions';
import { JsonStore, type AppLogger } from './store';

interface StoredExtension {
  id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  installedAt: number;
  chromeId: string | null;
  loadError: string | null;
}

interface ExtensionIndex {
  items: StoredExtension[];
}

interface LoadedExtension {
  id?: string;
  name?: string;
  version?: string;
}

interface SessionExtensionsApi {
  loadExtension(extensionPath: string, options?: { allowFileAccess?: boolean }): Promise<LoadedExtension>;
  removeExtension(extensionId: string): Promise<void> | void;
  getAllExtensions(): LoadedExtension[];
}

const MAX_EXTENSION_BYTES = 100 * 1024 * 1024;
const MAX_EXTENSION_FILES = 5000;

function extensionsApiOf(ses: Session): SessionExtensionsApi | null {
  const api = (ses as unknown as { extensions?: SessionExtensionsApi }).extensions;
  return api ?? null;
}

function walkExtensionFolder(root: string): { files: number; bytes: number; hasSymlink: boolean } {
  let files = 0;
  let bytes = 0;
  let hasSymlink = false;
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) {
        hasSymlink = true;
        continue;
      }
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        files += 1;
        bytes += fs.statSync(full).size;
      }
    }
  }
  return { files, bytes, hasSymlink };
}

export class ExtensionManager {
  private indexStore: JsonStore<ExtensionIndex>;
  private managedDir: string;

  constructor(
    private logger: AppLogger,
    private sessions: SessionManager,
    private getWindow: () => BrowserWindow | null,
  ) {
    this.managedDir = path.join(app.getPath('userData'), 'extensions');
    this.indexStore = new JsonStore<ExtensionIndex>(
      'extensions.json',
      () => ({ items: [] }),
      (raw) => {
        const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<ExtensionIndex>;
        const items = Array.isArray(input.items)
          ? input.items.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
          : [];
        return { items };
      },
    );
    this.sessions.onCreate(async (ses) => {
      await this.applyToSession(ses);
    });
  }

  private items(): StoredExtension[] {
    return this.indexStore.get().items;
  }

  private save(items: StoredExtension[]): void {
    this.indexStore.set({ items });
  }

  private folderOf(item: StoredExtension): string {
    return path.join(this.managedDir, item.id);
  }

  list(): ExtensionInfo[] {
    const sessions = [...this.sessions.allSessions().values()];
    return this.items().map((item) => {
      let loaded = 0;
      for (const ses of sessions) {
        const api = extensionsApiOf(ses);
        if (!api) continue;
        try {
          if (api.getAllExtensions().some((ext) => ext.name === item.name)) loaded += 1;
        } catch {
          /* ignore */
        }
      }
      const folderExists = fs.existsSync(path.join(this.folderOf(item), 'manifest.json'));
      let error = item.loadError;
      if (!folderExists) error = 'files missing';
      return {
        id: item.id,
        name: item.name,
        version: item.version,
        description: item.description,
        enabled: item.enabled,
        error: error && item.enabled ? error : null,
        loadedSessions: loaded,
        totalSessions: sessions.length,
      };
    });
  }

  private emitChanged(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('extensions:changed', this.list());
  }

  async installFromDialog(): Promise<IpcResult> {
    const win = this.getWindow() ?? undefined;
    const result = await dialog.showOpenDialog(win as BrowserWindow, {
      title: 'Select extension folder (contains manifest.json)',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return { ok: true, canceled: true };
    return this.installFromPath(result.filePaths[0]);
  }

  async installFromPath(source: string): Promise<IpcResult> {
    try {
      const manifestPath = path.join(source, 'manifest.json');
      if (!fs.existsSync(manifestPath)) return { ok: false, error: 'invalidFolder' };
      let manifest: Record<string, unknown>;
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
      } catch {
        return { ok: false, error: 'invalidManifest' };
      }
      const manifestVersion = Number(manifest.manifest_version);
      if (manifestVersion !== 2 && manifestVersion !== 3) {
        return { ok: false, error: 'unsupportedManifest' };
      }
      const name = typeof manifest.name === 'string' ? manifest.name.trim() : '';
      const version = typeof manifest.version === 'string' ? manifest.version.trim() : '';
      if (!name || !version) return { ok: false, error: 'invalidManifest' };

      const stats = walkExtensionFolder(source);
      if (stats.hasSymlink) return { ok: false, error: 'symlink' };
      if (stats.files > MAX_EXTENSION_FILES || stats.bytes > MAX_EXTENSION_BYTES) {
        return { ok: false, error: 'tooLarge' };
      }
      if (this.items().some((item) => item.name === name)) {
        return { ok: false, error: 'duplicate' };
      }

      const id = `ext-${crypto.randomUUID().slice(0, 8)}`;
      const destination = path.join(this.managedDir, id);
      try {
        fs.mkdirSync(this.managedDir, { recursive: true });
        fs.cpSync(source, destination, { recursive: true, dereference: false });
      } catch (error) {
        this.logger.error('EXTENSION', `copy failed: ${String(error)}`);
        return { ok: false, error: 'copyFailed' };
      }
      const item: StoredExtension = {
        id,
        name,
        version,
        description: typeof manifest.description === 'string' ? manifest.description : '',
        enabled: true,
        installedAt: Date.now(),
        chromeId: null,
        loadError: null,
      };
      this.save([...this.items(), item]);
      await this.loadIntoAllSessions(item);
      this.emitChanged();
      return { ok: true };
    } catch (error) {
      this.logger.error('EXTENSION', `install failed: ${String(error)}`);
      return { ok: false, error: 'unknown' };
    }
  }

  private async loadIntoSession(ses: Session, item: StoredExtension): Promise<boolean> {
    const api = extensionsApiOf(ses);
    if (!api) return false;
    try {
      if (api.getAllExtensions().some((ext) => ext.name === item.name)) return true;
      const loaded = await api.loadExtension(this.folderOf(item), { allowFileAccess: false });
      if (loaded?.id) item.chromeId = loaded.id;
      item.loadError = null;
      return true;
    } catch (error) {
      item.loadError = String(error);
      this.logger.warn('EXTENSION', `[account-session] failed to load ${item.name}: ${String(error)}`);
      return false;
    }
  }

  private async unloadFromSession(ses: Session, item: StoredExtension): Promise<void> {
    const api = extensionsApiOf(ses);
    if (!api) return;
    try {
      const loaded = api.getAllExtensions().find((ext) => ext.name === item.name);
      const id = item.chromeId ?? loaded?.id;
      if (id) await api.removeExtension(id);
    } catch (error) {
      this.logger.warn('EXTENSION', `failed to unload ${item.name}: ${String(error)}`);
    }
  }

  private async loadIntoAllSessions(item: StoredExtension): Promise<void> {
    for (const ses of this.sessions.allSessions().values()) {
      await this.loadIntoSession(ses, item);
    }
    this.persistChromeIds();
  }

  private async unloadFromAllSessions(item: StoredExtension): Promise<void> {
    for (const ses of this.sessions.allSessions().values()) {
      await this.unloadFromSession(ses, item);
    }
    item.chromeId = null;
  }

  private persistChromeIds(): void {
    // items are mutated in place inside the stored index object
    this.save(this.items());
  }

  async applyToSession(ses: Session): Promise<void> {
    for (const item of this.items()) {
      if (!item.enabled) continue;
      if (!fs.existsSync(path.join(this.folderOf(item), 'manifest.json'))) {
        item.loadError = 'files missing';
        continue;
      }
      await this.loadIntoSession(ses, item);
    }
    this.persistChromeIds();
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    const item = this.items().find((candidate) => candidate.id === id);
    if (!item) return;
    item.enabled = enabled;
    item.loadError = null;
    if (enabled) await this.loadIntoAllSessions(item);
    else await this.unloadFromAllSessions(item);
    this.save(this.items());
    this.emitChanged();
  }

  async reload(id: string): Promise<void> {
    const item = this.items().find((candidate) => candidate.id === id);
    if (!item) return;
    await this.unloadFromAllSessions(item);
    item.loadError = null;
    if (item.enabled) await this.loadIntoAllSessions(item);
    this.save(this.items());
    this.emitChanged();
  }

  async remove(id: string): Promise<void> {
    const item = this.items().find((candidate) => candidate.id === id);
    if (!item) return;
    await this.unloadFromAllSessions(item);
    try {
      fs.rmSync(this.folderOf(item), { recursive: true, force: true });
    } catch (error) {
      this.logger.warn('EXTENSION', `failed to delete ${item.name}: ${String(error)}`);
    }
    this.save(this.items().filter((candidate) => candidate.id !== id));
    this.emitChanged();
  }

  async openFolder(): Promise<void> {
    fs.mkdirSync(this.managedDir, { recursive: true });
    await shell.openPath(this.managedDir);
  }
}
