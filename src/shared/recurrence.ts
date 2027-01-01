import type { Reminder, ReminderRepeat } from './types';

/** Compute the timestamp for the occurrence following `from`, or null when non-recurring. */
export function nextOccurrence(from: number, repeat: ReminderRepeat): number | null {
  const date = new Date(from);
  switch (repeat.type) {
    case 'none':
      return null;
    case 'interval': {
      const minutes = Math.max(1, Math.round(repeat.intervalMinutes ?? 30));
      return from + minutes * 60_000;
    }
    case 'daily':
      date.setDate(date.getDate() + 1);
      return date.getTime();
    case 'weekly':
      date.setDate(date.getDate() + 7);
      return date.getTime();
    case 'weekdays': {
      do {
        date.setDate(date.getDate() + 1);
      } while (date.getDay() === 0 || date.getDay() === 6);
      return date.getTime();
    }
    default:
      return null;
  }
}

export function isReminderDue(reminder: Reminder, now = Date.now()): boolean {
  if (reminder.completedAt) return false;
  return reminder.nextAt <= now;
}

export function describeRepeat(repeat: ReminderRepeat): string {
  switch (repeat.type) {
    case 'none':
      return 'none';
    case 'daily':
      return 'daily';
    case 'weekly':
      return 'weekly';
    case 'weekdays':
      return 'weekdays';
    case 'interval':
      return `interval:${Math.max(1, Math.round(repeat.intervalMinutes ?? 30))}`;
    default:
      return 'none';
  }
}
