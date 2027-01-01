import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export class JsonStore<T> {
  private filePath: string;
  private loaded: T | null = null;

  constructor(
    filename: string,
    private defaults: () => T,
    private normalize?: (raw: unknown) => T,
  ) {
    this.filePath = path.join(app.getPath('userData'), filename);
  }

  get(): T {
    if (this.loaded === null) {
      this.loaded = this.read();
    }
    return this.loaded;
  }

  set(value: T): T {
    this.loaded = value;
    this.write(value);
    return value;
  }

  update(mutator: (current: T) => T): T {
    return this.set(mutator(this.get()));
  }

  private read(): T {
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as unknown;
      return this.normalize ? this.normalize(raw) : (raw as T);
    } catch {
      return this.defaults();
    }
  }

  private write(value: T): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (error) {
      console.error(`[store] failed to write ${this.filePath}`, error);
    }
  }
}

const LOG_BUFFER_LIMIT = 500;

export class AppLogger {
  private dir: string;
  private buffer: string[] = [];
  private timer: NodeJS.Timeout | null = null;
  private writing = false;

  constructor() {
    this.dir = path.join(app.getPath('userData'), 'logs');
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      this.prune();
    } catch {
      /* ignore */
    }
    app.on('will-quit', () => this.flushSync());
  }

  private currentFile(): string {
    const day = new Date().toISOString().slice(0, 10);
    return path.join(this.dir, `paneldeck-${day}.log`);
  }

  private prune(): void {
    const files = fs
      .readdirSync(this.dir)
      .filter((f) => f.startsWith('paneldeck-') && f.endsWith('.log'))
      .sort();
    while (files.length > 7) {
      const oldest = files.shift();
      if (oldest) fs.unlinkSync(path.join(this.dir, oldest));
    }
  }

  log(level: 'debug' | 'info' | 'warn' | 'error', scope: string, message: string): void {
    const line = `${new Date().toISOString()} [${level.toUpperCase().padEnd(5)}] [${scope}] ${message}`;
    if (!app.isPackaged) console.log(line);
    this.buffer.push(line);
    if (this.buffer.length >= LOG_BUFFER_LIMIT) {
      this.flush();
    } else if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), 250);
      this.timer.unref?.();
    }
  }

  debug(scope: string, message: string): void {
    this.log('debug', scope, message);
  }
  info(scope: string, message: string): void {
    this.log('info', scope, message);
  }
  warn(scope: string, message: string): void {
    this.log('warn', scope, message);
  }
  error(scope: string, message: string): void {
    this.log('error', scope, message);
  }

  private flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.writing || this.buffer.length === 0) return;
    const text = this.buffer.join('\n') + '\n';
    this.buffer = [];
    this.writing = true;
    fs.appendFile(this.currentFile(), text, 'utf8', () => {
      this.writing = false;
      if (this.buffer.length > 0) this.flush();
    });
  }

  private flushSync(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.buffer.length === 0) return;
    const text = this.buffer.join('\n') + '\n';
    this.buffer = [];
    try {
      fs.appendFileSync(this.currentFile(), text, 'utf8');
    } catch {
      /* ignore */
    }
  }
}
