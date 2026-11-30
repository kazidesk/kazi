import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlarmClock, Bell, Check, Clock, Monitor, Plus, Trash2 } from 'lucide-react';
import { formatCountdown, formatDateTime } from '../../lib/formatters';
import { platform } from '../../platform';
import { db, type ReminderRecord } from '../../store/db';

function advanceTimestamp(ts: number, repeat: ReminderRecord['repeat']): number {
  const d = new Date(ts);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

export const Reminders: React.FC = () => {
  const reminders = useLiveQuery(
    () => db.reminders.orderBy('dueAt').toArray(),
    [],
    [],
  );

  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    platform.notifications.getPermission(),
  );
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [dueInput, setDueInput] = useState(() => {
    const d = new Date(Date.now() + 30 * 60000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [repeat, setRepeat] = useState<ReminderRecord['repeat']>('none');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const requestNotifPermission = async () => {
    const res = await platform.notifications.requestPermission();
    setPermission(res);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueInput) return;
    const dueMs = new Date(dueInput).getTime();
    if (Number.isNaN(dueMs)) return;

    await db.reminders.put({
      id: crypto.randomUUID(),
      title: title.trim(),
      notes: notes.trim(),
      dueAt: dueMs,
      repeat,
      status: 'active',
      snoozedUntil: null,
      notifiedAt: null,
      createdAt: Date.now(),
    });

    setTitle('');
    setNotes('');
  };

  const snoozeReminder = async (r: ReminderRecord, mins: number) => {
    const nextTime = Date.now() + mins * 60000;
    await db.reminders.update(r.id, {
      status: 'snoozed',
      snoozedUntil: nextTime,
      dueAt: nextTime,
      notifiedAt: null,
    });
  };

  const completeReminder = async (r: ReminderRecord) => {
    if (r.repeat !== 'none') {
      const nextDue = advanceTimestamp(r.dueAt, r.repeat);
      await db.reminders.update(r.id, {
        dueAt: nextDue,
        status: 'active',
        snoozedUntil: null,
        notifiedAt: null,
      });
    } else {
      await db.reminders.update(r.id, { status: 'done' });
    }
  };

  const activeList = reminders.filter((r) => r.status !== 'done');
  const completedList = reminders.filter((r) => r.status === 'done');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Reminders &amp; Alarms
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Schedule local reminders with repeat intervals, snooze, and browser notifications.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Monitor className="h-3.5 w-3.5" />
          <span>Background tray alarms: Full support in desktop version</span>
        </div>
      </div>

      {/* Browser notification status bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 text-sm">
          <Bell className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span className="text-slate-700 dark:text-slate-300">
            Browser Notifications:{' '}
            <strong className="font-semibold capitalize">{permission}</strong>
          </span>
        </div>
        {permission !== 'granted' && permission !== 'unsupported' && (
          <button
            type="button"
            onClick={requestNotifPermission}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Enable Notifications
          </button>
        )}
        {permission === 'granted' && (
          <button
            type="button"
            onClick={() =>
              void platform.notifications.show({
                title: 'Kazi Desk Reminder Test',
                body: 'Local notifications are active on this device.',
              })
            }
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Send Test Alert
          </button>
        )}
      </div>

      {/* Create form */}
      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          New Reminder
        </h2>
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Submit tax return or Review Lab 4"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Date &amp; Time
            </label>
            <input
              type="datetime-local"
              required
              value={dueInput}
              onChange={(e) => setDueInput(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Repeat
            </label>
            <select
              value={repeat}
              onChange={(e) => setRepeat(e.target.value as ReminderRecord['repeat'])}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="none">Once</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes..."
            className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Add Reminder
          </button>
        </div>
      </form>

      {/* Active reminders */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Upcoming &amp; Active ({activeList.length})
          </h2>
        </div>

        {activeList.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No active reminders scheduled.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeList.map((r) => {
              const cd = formatCountdown(r.dueAt, nowMs);
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <AlarmClock className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {r.title}
                      </span>
                    </div>
                    {r.notes && (
                      <p className="mt-0.5 pl-6 text-xs text-slate-500 dark:text-slate-400">
                        {r.notes}
                      </p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-2 pl-6 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      <span>{formatDateTime(r.dueAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          cd.isOverdue
                            ? 'font-medium text-red-600 dark:text-red-400'
                            : cd.isUrgent
                              ? 'font-medium text-amber-600 dark:text-amber-400'
                              : ''
                        }
                      >
                        {cd.label}
                      </span>
                      {r.repeat !== 'none' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">Repeats {r.repeat}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void snoozeReminder(r, 15)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Clock className="h-3 w-3" />
                      +15m
                    </button>
                    <button
                      type="button"
                      onClick={() => void snoozeReminder(r, 60)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      +1h
                    </button>
                    <button
                      type="button"
                      onClick={() => void completeReminder(r)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {r.repeat !== 'none' ? 'Next' : 'Done'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void db.reminders.delete(r.id)}
                      aria-label={`Delete ${r.title}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {completedList.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 dark:border-slate-800">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Completed ({completedList.length})
            </h2>
            <button
              type="button"
              onClick={() => void db.reminders.bulkDelete(completedList.map((c) => c.id))}
              className="text-xs text-slate-500 hover:text-red-600"
            >
              Clear Completed
            </button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {completedList.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-5 py-2.5 text-sm text-slate-400">
                <span className="line-through">{r.title}</span>
                <button
                  type="button"
                  onClick={() => void db.reminders.delete(r.id)}
                  className="text-xs hover:text-red-600"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
