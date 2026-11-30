import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, Check, Plus, Trash2 } from 'lucide-react';
import { formatCountdown, formatDateTime } from '../../lib/formatters';
import { db, type ExamDeadlineRecord } from '../../store/db';

export const ExamPlanner: React.FC = () => {
  const items = useLiveQuery(() => db.examDeadlines.orderBy('dueAt').toArray(), [], []);

  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('');
  const [type, setType] = useState<'exam' | 'deadline'>('exam');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [dueInput, setDueInput] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueInput) return;
    const dueAt = new Date(dueInput).getTime();
    if (Number.isNaN(dueAt)) return;

    const record: ExamDeadlineRecord = {
      id: crypto.randomUUID(),
      title: title.trim(),
      course: course.trim() || 'General',
      type,
      location: location.trim(),
      notes: notes.trim(),
      dueAt,
      completed: false,
      createdAt: Date.now(),
    };
    await db.examDeadlines.put(record);
    setTitle('');
    setCourse('');
    setLocation('');
    setNotes('');
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Exam &amp; Deadline Planner
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Track exams, project submissions, and milestones with live countdowns synced to your Dashboard.
        </p>
      </div>

      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold">Add Exam or Deadline</h2>
        <div className="grid gap-3 sm:grid-cols-12">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (e.g. Calculus Midterm)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-4 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            placeholder="Course / Project"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'exam' | 'deadline')}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="exam">Exam</option>
            <option value="deadline">Deadline</option>
          </select>
          <input
            type="datetime-local"
            required
            value={dueInput}
            onChange={(e) => setDueInput(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs sm:col-span-4 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Venue / Room (optional)"
            className="flex-1 min-w-[180px] rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Topics or checklist notes (optional)"
            className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Schedule
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Scheduled Items ({items.length})</h2>
        </div>

        {items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No exams or deadlines added yet.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((item) => {
              const cd = formatCountdown(item.dueAt, nowMs);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        void db.examDeadlines.update(item.id, { completed: !item.completed })
                      }
                      aria-label={`Toggle ${item.title}`}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        item.completed
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {item.completed && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          item.completed
                            ? 'text-slate-400 line-through'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {item.course} · <span className="capitalize">{item.type}</span>
                        {item.location ? ` · ${item.location}` : ''} · {formatDateTime(item.dueAt)}
                      </p>
                      {item.notes && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {item.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {!item.completed && (
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums ${
                          cd.isOverdue
                            ? 'text-red-600 dark:text-red-400'
                            : cd.isUrgent
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        {cd.label}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void db.examDeadlines.delete(item.id)}
                      className="rounded p-1.5 text-slate-400 hover:text-red-600"
                      aria-label={`Delete ${item.title}`}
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
    </div>
  );
};
