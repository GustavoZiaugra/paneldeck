import { BrowserWindow, Notification } from 'electron';
import crypto from 'node:crypto';
import type { Reminder, ReminderPriority, ReminderRepeat, RepeatType } from '../shared/types';
import { nextOccurrence } from '../shared/recurrence';
import { JsonStore, type AppLogger } from './store';

const REPEAT_TYPES: RepeatType[] = ['none', 'daily', 'weekly', 'weekdays', 'interval'];
const PRIORITIES: ReminderPriority[] = ['low', 'normal', 'high'];

function normalizeRepeat(raw: unknown): ReminderRepeat {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<ReminderRepeat>;
  const type = REPEAT_TYPES.includes(input.type as RepeatType) ? (input.type as RepeatType) : 'none';
  const repeat: ReminderRepeat = { type };
  if (type === 'interval') {
    const minutes = Number(input.intervalMinutes);
    repeat.intervalMinutes = Number.isFinite(minutes) ? Math.min(1440, Math.max(1, Math.round(minutes))) : 30;
  }
  return repeat;
}

function normalizeReminder(raw: unknown): Reminder | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Partial<Reminder>;
  if (typeof input.id !== 'string' || typeof input.title !== 'string') return null;
  const priority = PRIORITIES.includes(input.priority as ReminderPriority)
    ? (input.priority as ReminderPriority)
    : 'normal';
  return {
    id: input.id,
    title: input.title,
    notes: typeof input.notes === 'string' ? input.notes : '',
    accountId: typeof input.accountId === 'string' && input.accountId ? input.accountId : null,
    priority,
    nextAt: typeof input.nextAt === 'number' && Number.isFinite(input.nextAt) ? input.nextAt : Date.now(),
    repeat: normalizeRepeat(input.repeat),
    sound: input.sound !== false,
    createdAt: typeof input.createdAt === 'number' ? input.createdAt : Date.now(),
    completedAt: typeof input.completedAt === 'number' ? input.completedAt : null,
    lastNotifiedFor: typeof input.lastNotifiedFor === 'number' ? input.lastNotifiedFor : null,
  };
}

export class ReminderManager {
  private store: JsonStore<Reminder[]>;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private logger: AppLogger,
    private getWindow: () => BrowserWindow | null,
  ) {
    this.store = new JsonStore<Reminder[]>(
      'reminders.json',
      () => [],
      (raw) => (Array.isArray(raw) ? raw.map(normalizeReminder).filter((r): r is Reminder => r !== null) : []),
    );
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 15_000);
    this.timer.unref?.();
    setTimeout(() => this.tick(), 1500).unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  list(): Reminder[] {
    return this.store.get().map((reminder) => ({ ...reminder, repeat: { ...reminder.repeat } }));
  }

  private emitChanged(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('reminders:changed', this.list());
  }

  private tick(): void {
    const now = Date.now();
    let changed = false;
    for (const reminder of this.store.get()) {
      if (reminder.completedAt) continue;
      if (reminder.nextAt > now) continue;
      if (reminder.lastNotifiedFor === reminder.nextAt) continue;
      reminder.lastNotifiedFor = reminder.nextAt;
      changed = true;
      this.notify(reminder);
      const win = this.getWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('reminders:alert', { ...reminder, repeat: { ...reminder.repeat } });
      }
    }
    if (changed) {
      this.store.set(this.store.get());
      this.emitChanged();
    }
  }

  private notify(reminder: Reminder): void {
    if (!Notification.isSupported()) return;
    try {
      const notification = new Notification({
        title: reminder.title,
        body: reminder.notes || 'Reminder',
        silent: !reminder.sound,
      });
      notification.on('click', () => {
        const win = this.getWindow();
        if (win && !win.isDestroyed()) {
          if (win.isMinimized()) win.restore();
          win.show();
          win.focus();
          win.webContents.send('reminders:focus', reminder.id);
        }
      });
      notification.show();
    } catch (error) {
      this.logger.warn('REMINDER', `notification failed: ${String(error)}`);
    }
  }

  save(input: Partial<Reminder> & { title: string }): Reminder[] {
    const items = this.store.get();
    const existing = input.id ? items.find((item) => item.id === input.id) : undefined;
    const repeat = normalizeRepeat(input.repeat ?? existing?.repeat);
    const priority = PRIORITIES.includes(input.priority as ReminderPriority)
      ? (input.priority as ReminderPriority)
      : existing?.priority ?? 'normal';
    const nextAtRaw = Number(input.nextAt ?? existing?.nextAt ?? Date.now() + 60_000);
    const nextAt = Number.isFinite(nextAtRaw) ? nextAtRaw : Date.now() + 60_000;

    if (existing) {
      const scheduleChanged = existing.nextAt !== nextAt || JSON.stringify(existing.repeat) !== JSON.stringify(repeat);
      existing.title = input.title.trim() || existing.title;
      existing.notes = typeof input.notes === 'string' ? input.notes : existing.notes;
      existing.accountId = input.accountId === undefined ? existing.accountId : input.accountId || null;
      existing.priority = priority;
      existing.nextAt = nextAt;
      existing.repeat = repeat;
      existing.sound = input.sound === undefined ? existing.sound : Boolean(input.sound);
      if (input.completedAt !== undefined) existing.completedAt = input.completedAt;
      if (scheduleChanged) existing.lastNotifiedFor = null;
    } else {
      const created: Reminder = {
        id: `rem-${crypto.randomUUID().slice(0, 8)}`,
        title: input.title.trim() || 'Reminder',
        notes: typeof input.notes === 'string' ? input.notes : '',
        accountId: input.accountId || null,
        priority,
        nextAt,
        repeat,
        sound: input.sound !== false,
        createdAt: Date.now(),
        completedAt: null,
        lastNotifiedFor: null,
      };
      items.push(created);
    }
    this.store.set(items);
    this.emitChanged();
    return this.list();
  }

  remove(id: string): Reminder[] {
    this.store.set(this.store.get().filter((item) => item.id !== id));
    this.emitChanged();
    return this.list();
  }

  complete(id: string): Reminder[] {
    const items = this.store.get();
    const reminder = items.find((item) => item.id === id);
    if (reminder) {
      if (reminder.repeat.type !== 'none' && !reminder.completedAt) {
        const next = nextOccurrence(reminder.nextAt, reminder.repeat);
        if (next !== null) {
          reminder.nextAt = next;
          reminder.lastNotifiedFor = null;
        } else {
          reminder.completedAt = Date.now();
        }
      } else if (!reminder.completedAt) {
        reminder.completedAt = Date.now();
        reminder.lastNotifiedFor = reminder.nextAt;
      }
      this.store.set(items);
      this.emitChanged();
    }
    return this.list();
  }

  snooze(id: string, minutes: number): Reminder[] {
    const items = this.store.get();
    const reminder = items.find((item) => item.id === id);
    if (reminder && !reminder.completedAt) {
      const safeMinutes = Math.min(24 * 60, Math.max(1, Math.round(Number(minutes) || 5)));
      reminder.nextAt = Date.now() + safeMinutes * 60_000;
      reminder.lastNotifiedFor = null;
      this.store.set(items);
      this.emitChanged();
    }
    return this.list();
  }
}
