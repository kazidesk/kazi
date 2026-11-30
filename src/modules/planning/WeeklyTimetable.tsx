import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { db, type TimetableBlockRecord } from '../../store/db';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const COLORS = [
  { name: 'Cobalt', value: '#2563EB' },
  { name: 'Emerald', value: '#059669' },
  { name: 'Amber', value: '#D97706' },
  { name: 'Violet', value: '#7C3AED' },
  { name: 'Rose', value: '#E11D48' },
  { name: 'Slate', value: '#475569' },
];

export const WeeklyTimetable: React.FC = () => {
  const blocks = useLiveQuery(
    () => db.timetableBlocks.orderBy('startTime').toArray(),
    [],
    [],
  );

  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState(COLORS[0].value);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const item: TimetableBlockRecord = {
      id: crypto.randomUUID(),
      dayOfWeek,
      startTime,
      endTime,
      title: title.trim(),
      location: location.trim(),
      color,
      createdAt: Date.now(),
    };
    await db.timetableBlocks.put(item);
    setTitle('');
    setLocation('');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Weekly Timetable
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Organize your recurring weekly classes, shifts, and deep-work blocks in a colour-coded grid.
        </p>
      </div>

      {/* Add Block Form */}
      <form
        onSubmit={handleAdd}
        className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-900"
      >
        <select
          value={dayOfWeek}
          onChange={(e) => setDayOfWeek(Number(e.target.value))}
          aria-label="Day of week"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        >
          {DAYS.map((d, idx) => (
            <option key={d} value={idx}>
              {d}
            </option>
          ))}
        </select>

        <input
          type="time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          aria-label="Start time"
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />

        <input
          type="time"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          aria-label="End time"
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />

        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Class or shift title *"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />

        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Room / Location"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
        />

        <div className="flex items-center gap-1.5 sm:col-span-1">
          {COLORS.slice(0, 4).map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setColor(c.value)}
              style={{ backgroundColor: c.value }}
              className={`h-5 w-5 rounded-full border-2 ${
                color === c.value ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
              }`}
              aria-label={`Color ${c.name}`}
            />
          ))}
        </div>

        <button
          type="submit"
          className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:col-span-1"
          aria-label="Add schedule block"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>

      {/* 7-Day Grid */}
      <div className="grid gap-3 md:grid-cols-7">
        {DAYS.map((dayName, dayIdx) => {
          const dayBlocks = blocks.filter((b) => b.dayOfWeek === dayIdx);
          return (
            <div
              key={dayName}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="border-b border-slate-100 pb-2 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
                {dayName}
              </div>

              <div className="mt-2.5 flex-1 space-y-2">
                {dayBlocks.length === 0 ? (
                  <p className="py-6 text-center text-[11px] text-slate-400">Free</p>
                ) : (
                  dayBlocks.map((blk) => (
                    <div
                      key={blk.id}
                      style={{ backgroundColor: `${blk.color}18`, borderColor: `${blk.color}40` }}
                      className="group relative rounded-lg border p-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => void db.timetableBlocks.delete(blk.id)}
                        className="absolute right-1.5 top-1.5 hidden rounded p-0.5 text-slate-500 hover:text-red-600 group-hover:block"
                        aria-label={`Remove ${blk.title}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                      <p
                        style={{ color: blk.color }}
                        className="font-mono text-[11px] font-semibold tabular-nums"
                      >
                        {blk.startTime}–{blk.endTime}
                      </p>
                      <p className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                        {blk.title}
                      </p>
                      {blk.location && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {blk.location}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
