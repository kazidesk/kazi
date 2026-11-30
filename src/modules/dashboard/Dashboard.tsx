import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookMarked,
  CalendarClock,
  Check,
  Clock,
  FileText,
  Layers,
  Play,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { formatBytes, formatCountdown, formatDateTime, formatShortDate } from '../../lib/formatters';
import { useI18n } from '../../lib/i18n';
import { SIDEBAR_CATEGORIES, TOOLS_REGISTRY, type CategoryId } from '../../lib/toolsRegistry';
import { db, type ReminderRecord } from '../../store/db';

export const Dashboard: React.FC = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState<CategoryId | 'all'>('all');

  const reminders = useLiveQuery(
    () => db.reminders.where('status').notEqual('done').sortBy('dueAt'),
    [],
    [],
  );
  const todos = useLiveQuery(
    () => db.todos.filter((item) => !item.completed).toArray(),
    [],
    [],
  );
  const examDeadlines = useLiveQuery(
    () => db.examDeadlines.orderBy('dueAt').filter((ex) => !ex.completed).toArray(),
    [],
    [],
  );
  const recentFiles = useLiveQuery(
    () => db.recentFiles.orderBy('processedAt').reverse().limit(6).toArray(),
    [],
    [],
  );
  const focusSessions = useLiveQuery(
    () => db.focusSessions.orderBy('completedAt').reverse().toArray(),
    [],
    [],
  );

  const todayKey = new Date().toISOString().slice(0, 10);
  const flashcardStats = useLiveQuery(async () => {
    const [log, allCards] = await Promise.all([
      db.flashcardDailyLogs.get(todayKey),
      db.flashcards.toArray(),
    ]);
    const now = Date.now();
    const dueCount = allCards.filter((c) => c.nextReviewAt <= now).length;
    return {
      reviewedToday: log?.count ?? 0,
      dueCount,
      totalCards: allCards.length,
    };
  }, [todayKey]);

  const activeReadingBook = useLiveQuery(async () => {
    const books = await db.ebooks.orderBy('lastReadAt').reverse().toArray();
    return books.find((b) => b.status === 'reading') ?? books[0] ?? null;
  }, []);

  const expiringDocsCount = useLiveQuery(async () => {
    const docs = await db.safeDocuments.toArray();
    const now = Date.now();
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    return docs.filter((d) => {
      if (!d.expiryDate) return false;
      const exp = new Date(`${d.expiryDate}T23:59:00`).getTime();
      return exp - now <= thirtyDays;
    }).length;
  }, [], 0);

  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const todaysFocusMins = focusSessions
    .filter(
      (s) =>
        s.mode === 'work' &&
        new Date(s.completedAt).toISOString().slice(0, 10) === todayKey,
    )
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  const endOfTodayMs = new Date();
  endOfTodayMs.setHours(23, 59, 59, 999);
  const todaysReminders = reminders.filter((r) => r.dueAt <= endOfTodayMs.getTime());

  const upcomingTodos = [...todos]
    .filter((item) => !!item.dueDate)
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
    .slice(0, 4);

  const quickTools = TOOLS_REGISTRY.filter(
    (tool) => tool.status === 'ready' && (activeCategory === 'all' || tool.category === activeCategory),
  );

  const markReminderDone = async (r: ReminderRecord) => {
    await db.reminders.update(r.id, { status: 'done' });
  };

  const snooze15 = async (r: ReminderRecord) => {
    const next = Date.now() + 15 * 60000;
    await db.reminders.update(r.id, {
      status: 'snoozed',
      dueAt: next,
      snoozedUntil: next,
      notifiedAt: null,
    });
  };

  const todayFormatted = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {todayFormatted} · KaziDesk.com · Free · No Login · Data Stays on Your Device
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t('dashboardGreeting')}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {expiringDocsCount > 0 && (
            <Link
              to="/records/doc-safe"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="tabular-nums">{expiringDocsCount}</span> Document Expiry Alert
            </Link>
          )}
          <button
            type="button"
            onClick={() => navigate('/planning/focus-timer')}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
          >
            <Play className="h-3.5 w-3.5" />
            {t('startFocus')}
          </button>
        </div>
      </div>

      {/* Primary Workspace Grid: Today's Reminders + Upcoming Deadlines + Focus & Study */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Today's Reminders */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('todaysReminders')}
              </h2>
            </div>
            <Link
              to="/planning/reminders"
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Manage
            </Link>
          </div>

          {todaysReminders.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No reminders due today.
              </p>
              <Link
                to="/planning/reminders"
                className="mt-2 inline-block text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                + Schedule a reminder
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {todaysReminders.slice(0, 5).map((r) => {
                const cd = formatCountdown(r.dueAt, nowMs);
                return (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {r.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {formatDateTime(r.dueAt)} ·{' '}
                        <span className={cd.isOverdue ? 'text-red-600 dark:text-red-400' : ''}>
                          {cd.label}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void snooze15(r)}
                        title="Snooze 15m"
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Clock className="inline h-3 w-3 mr-0.5" />
                        15m
                      </button>
                      <button
                        type="button"
                        onClick={() => void markReminderDone(r)}
                        title="Mark done"
                        className="rounded bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Upcoming Exams & Deadlines */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('upcomingDeadlines')}
              </h2>
            </div>
            <Link
              to="/planning/exams"
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Exam Planner
            </Link>
          </div>

          {examDeadlines.length === 0 && upcomingTodos.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No dated exams or deadlines yet.
              </p>
              <Link
                to="/planning/exams"
                className="mt-2 inline-block text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                + Add exam or deadline
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {examDeadlines.slice(0, 3).map((ex) => {
                const cd = formatCountdown(ex.dueAt, nowMs);
                return (
                  <li key={ex.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {ex.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {ex.course || 'General'} · {ex.type}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-medium text-amber-600 tabular-nums dark:text-amber-400">
                      {cd.label}
                    </span>
                  </li>
                );
              })}
              {upcomingTodos.map((td) => {
                const dueMs = new Date(`${td.dueDate}T23:59:00`).getTime();
                const cd = formatCountdown(dueMs, nowMs);
                return (
                  <li key={td.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {td.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {td.category} · {td.dueDate ? formatShortDate(td.dueDate) : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-xs font-medium tabular-nums ${
                        cd.isOverdue
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {cd.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Focus Timer & Study Shortcut */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <Timer className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('focusShortcut')}
              </h2>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Focused today</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {todaysFocusMins} min
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {focusSessions.length} total sessions
              </p>
            </div>

            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Layers className="h-3.5 w-3.5" />
                  Flashcards
                </span>
                <Link
                  to="/precision/flashcards"
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Study
                </Link>
              </div>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                {flashcardStats?.reviewedToday ?? 0} reviewed today · {flashcardStats?.dueCount ?? 0} due
              </p>
            </div>

            {activeReadingBook && (
              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <BookMarked className="h-3.5 w-3.5" />
                    Kandle Reading
                  </span>
                  <Link
                    to="/precision/kandle"
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Read
                  </Link>
                </div>
                <p className="mt-1 truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                  {activeReadingBook.title}
                </p>
                <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  Page {activeReadingBook.currentPage}/{activeReadingBook.totalPages} (
                  {Math.round((activeReadingBook.currentPage / activeReadingBook.totalPages) * 100)}
                  %)
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <Link
              to="/planning/focus-timer"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {t('openTimer')}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/records/doc-safe"
              className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Open Document Safe
            </Link>
          </div>
        </section>
      </div>

      {/* Quick-Access Tool Tiles */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('quickAccess')} ({quickTools.length})
          </h2>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                activeCategory === 'all'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
              }`}
            >
              All ({TOOLS_REGISTRY.length})
            </button>
            {SIDEBAR_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {t(cat.labelKey)}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.id}
                to={tool.path}
                className="group flex items-start gap-3.5 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-400 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-600 dark:hover:bg-slate-800/60"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:group-hover:border-blue-900 dark:group-hover:bg-blue-950/50 dark:group-hover:text-blue-400">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tool.name}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {tool.shortDesc}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Files */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('recentFiles')}
          </h2>
          <span className="text-xs text-slate-400">Processed locally</span>
        </div>
        {recentFiles.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Files processed in PDF Studio or Image Compressor will be listed here for quick reference.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentFiles.map((rf) => (
              <li key={rf.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {rf.name}
                  </span>
                  <span className="hidden text-xs text-slate-400 sm:inline">
                    {rf.toolName}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  <span>{formatBytes(rf.sizeBytes)}</span>
                  <span>{formatDateTime(rf.processedAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
