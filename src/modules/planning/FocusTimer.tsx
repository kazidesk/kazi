import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { formatDateTime, formatTimeClock } from '../../lib/formatters';
import { platform } from '../../platform';
import { db, getSetting, setSetting } from '../../store/db';

type TimerMode = 'work' | 'shortBreak' | 'longBreak';

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.45);
    });
  } catch {
    // AudioContext blocked or unavailable
  }
}

export const FocusTimer: React.FC = () => {
  const sessions = useLiveQuery(
    () => db.focusSessions.orderBy('completedAt').reverse().toArray(),
    [],
    [],
  );

  const [workMins, setWorkMins] = useState(25);
  const [shortBreakMins, setShortBreakMins] = useState(5);
  const [longBreakMins, setLongBreakMins] = useState(15);

  const [mode, setMode] = useState<TimerMode>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState('');
  const endTimeRef = useRef<number | null>(null);

  useEffect(() => {
    Promise.all([
      getSetting<number>('focusWorkMinutes', 25),
      getSetting<number>('focusShortBreakMinutes', 5),
      getSetting<number>('focusLongBreakMinutes', 15),
    ]).then(([w, sb, lb]) => {
      setWorkMins(w);
      setShortBreakMins(sb);
      setLongBreakMins(lb);
      setSecondsLeft(w * 60);
    });
  }, []);

  const durationForMode = (m: TimerMode) => {
    if (m === 'work') return workMins;
    if (m === 'shortBreak') return shortBreakMins;
    return longBreakMins;
  };

  const switchMode = (nextMode: TimerMode) => {
    setRunning(false);
    endTimeRef.current = null;
    setMode(nextMode);
    setSecondsLeft(durationForMode(nextMode) * 60);
  };

  const handleSessionComplete = async (finishedMode: TimerMode) => {
    setRunning(false);
    endTimeRef.current = null;
    playGentleChime();

    const mins = durationForMode(finishedMode);
    await db.focusSessions.put({
      id: crypto.randomUUID(),
      mode: finishedMode,
      durationMinutes: mins,
      label: label.trim() || (finishedMode === 'work' ? 'Focus Session' : 'Break'),
      completedAt: Date.now(),
    });

    void platform.notifications.show({
      title: finishedMode === 'work' ? 'Focus session complete' : 'Break complete',
      body:
        finishedMode === 'work'
          ? `Great work! Take a ${shortBreakMins}-minute break.`
          : 'Ready to start your next focus block.',
    });

    const nextMode: TimerMode = finishedMode === 'work' ? 'shortBreak' : 'work';
    setMode(nextMode);
    setSecondsLeft(durationForMode(nextMode) * 60);
  };

  useEffect(() => {
    if (!running) return;
    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
    }

    const interval = window.setInterval(() => {
      if (!endTimeRef.current) return;
      const remaining = Math.ceil((endTimeRef.current - Date.now()) / 1000);
      if (remaining <= 0) {
        window.clearInterval(interval);
        void handleSessionComplete(mode);
      } else {
        setSecondsLeft(remaining);
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [running, mode]);

  const toggleRun = () => {
    if (running) {
      setRunning(false);
      endTimeRef.current = null;
    } else {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
      setRunning(true);
    }
  };

  const resetTimer = () => {
    setRunning(false);
    endTimeRef.current = null;
    setSecondsLeft(durationForMode(mode) * 60);
  };

  const updateDurations = async (nextW: number, nextSB: number, nextLB: number) => {
    const w = Math.min(120, Math.max(1, nextW));
    const sb = Math.min(60, Math.max(1, nextSB));
    const lb = Math.min(90, Math.max(1, nextLB));
    setWorkMins(w);
    setShortBreakMins(sb);
    setLongBreakMins(lb);
    await setSetting('focusWorkMinutes', w);
    await setSetting('focusShortBreakMinutes', sb);
    await setSetting('focusLongBreakMinutes', lb);
    if (!running) {
      setSecondsLeft((mode === 'work' ? w : mode === 'shortBreak' ? sb : lb) * 60);
    }
  };

  const totalSeconds = Math.max(1, durationForMode(mode) * 60);
  const progressRatio = Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds));
  const circumference = 2 * Math.PI * 86;

  // Weekly chart data (last 7 days)
  const weeklyStats = useMemo(() => {
    const days: Array<{ label: string; key: string; minutes: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const dayLabel = d.toLocaleDateString(undefined, { weekday: 'short' });
      days.push({ label: dayLabel, key, minutes: 0 });
    }
    sessions.forEach((s) => {
      if (s.mode !== 'work') return;
      const key = new Date(s.completedAt).toISOString().slice(0, 10);
      const slot = days.find((d) => d.key === key);
      if (slot) slot.minutes += s.durationMinutes;
    });
    const maxMins = Math.max(60, ...days.map((d) => d.minutes));
    return { days, maxMins };
  }, [sessions]);

  const totalWorkMinutes = sessions
    .filter((s) => s.mode === 'work')
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Focus Timer (Pomodoro)
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Stay on track with customizable focus intervals, local session logs, and weekly focus stats.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Timer Card */}
        <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
            {[
              { id: 'work' as const, label: 'Focus' },
              { id: 'shortBreak' as const, label: 'Short Break' },
              { id: 'longBreak' as const, label: 'Long Break' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchMode(item.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  mode === item.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative my-8 flex h-52 w-52 items-center justify-center">
            <svg className="h-52 w-52 -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
              <circle
                cx="100"
                cy="100"
                r="86"
                strokeWidth="8"
                fill="none"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="100"
                cy="100"
                r="86"
                strokeWidth="8"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progressRatio)}
                className="stroke-blue-600 transition-all duration-300 dark:stroke-blue-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-4xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
                {formatTimeClock(secondsLeft)}
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {mode === 'work' ? 'Deep Work' : mode === 'shortBreak' ? 'Short Break' : 'Long Break'}
              </span>
            </div>
          </div>

          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="What are you focusing on?"
            className="mb-5 w-full max-w-sm rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-center text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={resetTimer}
              className="rounded-lg border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Reset timer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleRun}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {running ? 'Pause' : 'Start'}
            </button>
            <button
              type="button"
              onClick={() => void handleSessionComplete(mode)}
              className="rounded-lg border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Complete and switch mode"
              title="Complete current block"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          {/* Customizable Lengths */}
          <div className="mt-7 grid w-full grid-cols-3 gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                Focus (min)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={workMins}
                onChange={(e) => void updateDurations(Number(e.target.value), shortBreakMins, longBreakMins)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                Short Break
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={shortBreakMins}
                onChange={(e) => void updateDurations(workMins, Number(e.target.value), longBreakMins)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400">
                Long Break
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={longBreakMins}
                onChange={(e) => void updateDurations(workMins, shortBreakMins, Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>
        </div>

        {/* Weekly Stats + History */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                7-Day Focus Minutes
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Total: {(totalWorkMinutes / 60).toFixed(1)} hrs
              </span>
            </div>

            <div className="mt-5 flex h-40 items-end justify-between gap-2">
              {weeklyStats.days.map((d) => {
                const heightPct = Math.round((d.minutes / weeklyStats.maxMins) * 100);
                return (
                  <div key={d.key} className="flex flex-1 flex-col items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {d.minutes > 0 ? `${d.minutes}m` : ''}
                    </span>
                    <div className="flex h-24 w-full items-end rounded-md bg-slate-100 p-1 dark:bg-slate-800">
                      <div
                        style={{ height: `${Math.max(d.minutes > 0 ? 10 : 0, heightPct)}%` }}
                        className="w-full rounded bg-blue-600 transition-all dark:bg-blue-500"
                      />
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{d.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Session History ({sessions.length})
              </h2>
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={() => void db.focusSessions.clear()}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {sessions.length === 0 ? (
                <p className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  Completed focus sessions will appear here.
                </p>
              ) : (
                sessions.slice(0, 15).map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {s.label}
                      </p>
                      <p className="text-slate-400">{formatDateTime(s.completedAt)}</p>
                    </div>
                    <span className="font-mono font-medium text-slate-700 tabular-nums dark:text-slate-300">
                      {s.durationMinutes} min
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
