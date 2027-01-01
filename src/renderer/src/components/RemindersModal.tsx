import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  Check,
  Clock,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Account, Reminder, ReminderPriority, ReminderRepeat, RepeatType } from '../../../shared/types';
import type { Translate } from '../i18n';
import { api } from '../api';
import { Field, formatDateTime, Modal } from './ui';

type Tab = 'today' | 'upcoming' | 'recurring' | 'done';

function toLocalInput(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): number {
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : Date.now() + 60_000;
}

export function RemindersModal(props: {
  t: Translate;
  locale: string;
  accounts: Account[];
  focusReminderId: string | null;
  onClose: () => void;
  onGoToAccount: (accountId: string) => void;
}) {
  const { t, locale } = props;
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [tab, setTab] = useState<Tab>('today');
  const [editing, setEditing] = useState<Reminder | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [accountId, setAccountId] = useState('');
  const [priority, setPriority] = useState<ReminderPriority>('normal');
  const [when, setWhen] = useState(() => toLocalInput(Date.now() + 10 * 60_000));
  const [repeatType, setRepeatType] = useState<RepeatType>('none');
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [sound, setSound] = useState(true);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickMinutes, setQuickMinutes] = useState(5);

  useEffect(() => {
    void api.reminders.list().then(setReminders);
    return api.reminders.onChanged(setReminders);
  }, []);

  const startEdit = (reminder: Reminder | 'new', presetMinutes?: number) => {
    if (reminder === 'new') {
      setEditing('new');
      setTitle(presetMinutes ? (quickTitle.trim() || (presetMinutes ? `${presetMinutes} min` : '')) : '');
      setNotes('');
      setAccountId('');
      setPriority('normal');
      setWhen(toLocalInput(Date.now() + (presetMinutes ?? 10) * 60_000));
      setRepeatType('none');
      setIntervalMinutes(30);
      setSound(true);
      return;
    }
    setEditing(reminder);
    setTitle(reminder.title);
    setNotes(reminder.notes);
    setAccountId(reminder.accountId ?? '');
    setPriority(reminder.priority);
    setWhen(toLocalInput(reminder.nextAt));
    setRepeatType(reminder.repeat.type);
    setIntervalMinutes(reminder.repeat.intervalMinutes ?? 30);
    setSound(reminder.sound);
  };

  const submit = async () => {
    if (!title.trim()) return;
    const repeat: ReminderRepeat =
      repeatType === 'interval'
        ? { type: 'interval', intervalMinutes: Math.max(1, Math.round(intervalMinutes) || 30) }
        : { type: repeatType };
    const payload: Partial<Reminder> & { title: string } = {
      title: title.trim(),
      notes,
      accountId: accountId || null,
      priority,
      nextAt: fromLocalInput(when),
      repeat,
      sound,
    };
    if (editing && editing !== 'new') payload.id = editing.id;
    for (const item of await api.reminders.save(payload)) {
      // list stays in sync through onChange
      void item;
    }
    setEditing(null);
  };

  const quickTimer = async () => {
    const minutes = Math.max(1, Math.min(1440, Math.round(quickMinutes) || 5));
    await api.reminders.save({
      title: quickTitle.trim() || `${minutes} min`,
      nextAt: Date.now() + minutes * 60_000,
      repeat: { type: 'none' },
      sound: true,
    });
    setQuickTitle('');
  };

  const endOfToday = useMemo(() => {
    const date = new Date();
    date.setHours(23, 59, 59, 999);
    return date.getTime();
  }, [reminders]);

  const active = reminders.filter((r) => !r.completedAt);
  const filtered = useMemo(() => {
    const sorted = [...reminders].sort((a, b) => a.nextAt - b.nextAt);
    switch (tab) {
      case 'today':
        return sorted.filter((r) => !r.completedAt && r.nextAt <= endOfToday);
      case 'upcoming':
        return sorted.filter((r) => !r.completedAt && r.nextAt > endOfToday);
      case 'recurring':
        return sorted.filter((r) => !r.completedAt && r.repeat.type !== 'none');
      case 'done':
        return sorted.filter((r) => Boolean(r.completedAt)).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    }
  }, [reminders, tab, endOfToday]);

  const accountName = (id: string | null) => props.accounts.find((a) => a.id === id)?.name ?? null;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'today', label: t('tabToday') },
    { id: 'upcoming', label: t('tabUpcoming') },
    { id: 'recurring', label: t('tabRecurring') },
    { id: 'done', label: t('tabDone') },
  ];

  return (
    <Modal title={t('remindersTitle')} onClose={props.onClose} width={780} className="reminders-modal">
      <div className="reminders-top">
        <div className="quick-timer">
          <Timer size={16} />
          <span className="small">{t('quickTimer')}</span>
          <input
            className="input narrow-input"
            placeholder={t('reminderTitle')}
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
          />
          <input
            className="input tiny-input"
            type="number"
            min={1}
            max={1440}
            value={quickMinutes}
            onChange={(e) => setQuickMinutes(Number(e.target.value))}
          />
          <span className="small muted">{t('intervalMinutes')}</span>
          <button className="btn primary small" onClick={() => void quickTimer()}>
            <Clock size={14} /> {t('startTimer')}
          </button>
        </div>
        <button className="btn primary" onClick={() => startEdit('new')}>
          <Plus size={15} /> {t('reminderNew')}
        </button>
      </div>

      <div className="tabs">
        {tabs.map((item) => (
          <button key={item.id} className={`tab ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>
            {item.label}
            <span className="tab-count">
              {item.id === 'today'
                ? active.filter((r) => r.nextAt <= endOfToday).length
                : item.id === 'upcoming'
                  ? active.filter((r) => r.nextAt > endOfToday).length
                  : item.id === 'recurring'
                    ? active.filter((r) => r.repeat.type !== 'none').length
                    : reminders.filter((r) => r.completedAt).length}
            </span>
          </button>
        ))}
      </div>

      <div className="reminder-list">
        {filtered.length === 0 && <p className="muted center">{t('remindersEmpty')}</p>}
        {filtered.map((reminder) => {
          const overdue = !reminder.completedAt && reminder.nextAt <= Date.now();
          return (
            <div
              key={reminder.id}
              className={`reminder-item priority-${reminder.priority} ${overdue ? 'overdue' : ''} ${
                props.focusReminderId === reminder.id ? 'highlight' : ''
              }`}
            >
              <div className="reminder-icon">
                {reminder.repeat.type !== 'none' ? <Repeat size={16} /> : <Bell size={16} />}
              </div>
              <div className="reminder-main">
                <div className="reminder-title-row">
                  <strong>{reminder.title}</strong>
                  {reminder.priority !== 'normal' && (
                    <span className={`chip priority-${reminder.priority}`}>
                      {t(reminder.priority === 'high' ? 'priorityHigh' : 'priorityLow')}
                    </span>
                  )}
                  {overdue && <span className="chip error">{t('reminderDue')}</span>}
                  {reminder.repeat.type !== 'none' && (
                    <span className="chip">
                      {t(
                        reminder.repeat.type === 'daily'
                          ? 'repeatDaily'
                          : reminder.repeat.type === 'weekly'
                            ? 'repeatWeekly'
                            : reminder.repeat.type === 'weekdays'
                              ? 'repeatWeekdays'
                              : 'repeatInterval',
                      )}
                      {reminder.repeat.type === 'interval' ? ` ${reminder.repeat.intervalMinutes ?? 30}m` : ''}
                    </span>
                  )}
                </div>
                {reminder.notes && <p className="muted small">{reminder.notes}</p>}
                <div className="reminder-meta muted small">
                  <span>
                    <CalendarClock size={13} /> {formatDateTime(reminder.nextAt, locale)}
                  </span>
                  {accountName(reminder.accountId) && <span>· {accountName(reminder.accountId)}</span>}
                  <span>
                    {reminder.sound ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  </span>
                </div>
              </div>
              <div className="reminder-actions">
                {!reminder.completedAt && (
                  <>
                    {reminder.accountId && (
                      <button
                        className="btn small"
                        title={t('gotoAccount')}
                        onClick={() => {
                          if (reminder.accountId) props.onGoToAccount(reminder.accountId);
                        }}
                      >
                        {t('gotoAccount')}
                      </button>
                    )}
                    <button
                      className="btn small"
                      title={t('snooze5')}
                      onClick={() => void api.reminders.snooze(reminder.id, 5)}
                    >
                      +5m
                    </button>
                    <button
                      className="btn small"
                      title={t('snooze15')}
                      onClick={() => void api.reminders.snooze(reminder.id, 15)}
                    >
                      +15m
                    </button>
                    <button
                      className="icon-btn small"
                      title={t('complete')}
                      aria-label={t('complete')}
                      onClick={() => void api.reminders.complete(reminder.id)}
                    >
                      <Check size={16} />
                    </button>
                  </>
                )}
                <button
                  className="icon-btn small"
                  title={t('edit')}
                  aria-label={t('edit')}
                  onClick={() => startEdit(reminder)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="icon-btn small danger"
                  title={t('delete')}
                  aria-label={t('delete')}
                  onClick={() => void api.reminders.remove(reminder.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <Modal
          title={editing === 'new' ? t('reminderNew') : t('reminderEdit')}
          onClose={() => setEditing(null)}
          width={520}
          footer={
            <>
              <button className="btn" onClick={() => setEditing(null)}>
                {t('cancel')}
              </button>
              <button className="btn primary" onClick={() => void submit()} disabled={!title.trim()}>
                {t('save')}
              </button>
            </>
          }
        >
          <div className="form-grid">
            <Field label={t('reminderTitle')}>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
            </Field>
            <Field label={t('reminderNotes')}>
              <textarea className="input textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <div className="form-row">
              <Field label={t('reminderWhen')}>
                <input className="input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </Field>
              <Field label={t('reminderPriority')}>
                <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as ReminderPriority)}>
                  <option value="low">{t('priorityLow')}</option>
                  <option value="normal">{t('priorityNormal')}</option>
                  <option value="high">{t('priorityHigh')}</option>
                </select>
              </Field>
            </div>
            <Field label={t('reminderAccount')}>
              <select className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">{t('noAccount')}</option>
                {props.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-row">
              <Field label={t('reminderRepeat')}>
                <select className="input" value={repeatType} onChange={(e) => setRepeatType(e.target.value as RepeatType)}>
                  <option value="none">{t('repeatNone')}</option>
                  <option value="daily">{t('repeatDaily')}</option>
                  <option value="weekly">{t('repeatWeekly')}</option>
                  <option value="weekdays">{t('repeatWeekdays')}</option>
                  <option value="interval">{t('repeatInterval')}</option>
                </select>
              </Field>
              {repeatType === 'interval' && (
                <Field label={t('intervalMinutes')}>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={1440}
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                  />
                </Field>
              )}
            </div>
            <label className="inline-check">
              <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} />
              {t('reminderSound')}
            </label>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
