import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { I18nProvider } from './lib/i18n';
import { TOOLS_REGISTRY } from './lib/toolsRegistry';
import { VaultProvider } from './lib/vaultCrypto';
import { platform } from './platform';
import { db, ensureDbInitialized, getSetting, setSetting, type ThemeMode } from './store/db';

const Dashboard = lazy(() =>
  import('./modules/dashboard/Dashboard').then((m) => ({ default: m.Dashboard })),
);

// 1. File Tools
const PdfStudio = lazy(() =>
  import('./modules/files/PdfStudio').then((m) => ({ default: m.PdfStudio })),
);
const ImageCompressor = lazy(() =>
  import('./modules/files/ImageCompressor').then((m) => ({ default: m.ImageCompressor })),
);
const FormatConverters = lazy(() =>
  import('./modules/files/FormatConverters').then((m) => ({ default: m.FormatConverters })),
);
const BatchRenamer = lazy(() =>
  import('./modules/files/BatchRenamer').then((m) => ({ default: m.BatchRenamer })),
);
const FolderOrganizer = lazy(() =>
  import('./modules/files/FolderOrganizer').then((m) => ({ default: m.FolderOrganizer })),
);
const DuplicateFinder = lazy(() =>
  import('./modules/files/DuplicateFinder').then((m) => ({ default: m.DuplicateFinder })),
);

// 2. Capture
const DocumentScanner = lazy(() =>
  import('./modules/capture/DocumentScanner').then((m) => ({ default: m.DocumentScanner })),
);
const OcrExtractor = lazy(() =>
  import('./modules/capture/OcrExtractor').then((m) => ({ default: m.OcrExtractor })),
);
const ScreenRecorder = lazy(() =>
  import('./modules/capture/ScreenRecorder').then((m) => ({ default: m.ScreenRecorder })),
);
const AudioRecorder = lazy(() =>
  import('./modules/capture/AudioRecorder').then((m) => ({ default: m.AudioRecorder })),
);
const ScreenshotAnnotator = lazy(() =>
  import('./modules/capture/ScreenshotAnnotator').then((m) => ({ default: m.ScreenshotAnnotator })),
);

// 3. Time & Planning
const Reminders = lazy(() =>
  import('./modules/planning/Reminders').then((m) => ({ default: m.Reminders })),
);
const FocusTimer = lazy(() =>
  import('./modules/planning/FocusTimer').then((m) => ({ default: m.FocusTimer })),
);
const WeeklyTimetable = lazy(() =>
  import('./modules/planning/WeeklyTimetable').then((m) => ({ default: m.WeeklyTimetable })),
);
const ExamPlanner = lazy(() =>
  import('./modules/planning/ExamPlanner').then((m) => ({ default: m.ExamPlanner })),
);
const FolderBackup = lazy(() =>
  import('./modules/planning/FolderBackup').then((m) => ({ default: m.FolderBackup })),
);

// 4. Personal Records
const NotesTodos = lazy(() =>
  import('./modules/records/NotesTodos').then((m) => ({ default: m.NotesTodos })),
);
const GpaTracker = lazy(() =>
  import('./modules/records/GpaTracker').then((m) => ({ default: m.GpaTracker })),
);
const PasswordVault = lazy(() =>
  import('./modules/records/PasswordVault').then((m) => ({ default: m.PasswordVault })),
);
const BudgetTracker = lazy(() =>
  import('./modules/records/BudgetTracker').then((m) => ({ default: m.BudgetTracker })),
);
const DocumentSafe = lazy(() =>
  import('./modules/records/DocumentSafe').then((m) => ({ default: m.DocumentSafe })),
);

// 5. Precision Tools
const Calculators = lazy(() =>
  import('./modules/precision/Calculators').then((m) => ({ default: m.Calculators })),
);
const UnitConverter = lazy(() =>
  import('./modules/precision/UnitConverter').then((m) => ({ default: m.UnitConverter })),
);
const CitationManager = lazy(() =>
  import('./modules/precision/CitationManager').then((m) => ({ default: m.CitationManager })),
);
const Flashcards = lazy(() =>
  import('./modules/precision/Flashcards').then((m) => ({ default: m.Flashcards })),
);
const InvoicesReceipts = lazy(() =>
  import('./modules/precision/InvoicesReceipts').then((m) => ({ default: m.InvoicesReceipts })),
);
const KandleReader = lazy(() =>
  import('./modules/precision/KandleReader').then((m) => ({ default: m.KandleReader })),
);

const SettingsPage = lazy(() =>
  import('./modules/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const PageLoader: React.FC = () => (
  <div className="mx-auto max-w-4xl py-16 text-center text-sm text-slate-500 dark:text-slate-400">
    Loading workspace...
  </div>
);

const DEFAULT_SEO_TITLE = 'KaziDesk.com – Online Productivity & File Toolkit';
const DEFAULT_SEO_DESC =
  'Use 27 online productivity tools on KaziDesk.com: edit PDFs, scan documents, extract OCR text, read ebooks, encrypt passwords, and plan deadlines.';

const SeoSync: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const matchedTool = TOOLS_REGISTRY.find((tool) => tool.path === pathname);
    const title = matchedTool
      ? `${matchedTool.name} – KaziDesk.com Online Tool`
      : pathname === '/settings'
        ? 'Settings & Encrypted Backup – KaziDesk.com'
        : DEFAULT_SEO_TITLE;
    const description = matchedTool
      ? `${matchedTool.shortDesc} Available online on KaziDesk.com.`
      : DEFAULT_SEO_DESC;
    const currentUrl = window.location.href;

    document.title = title;

    const setMeta = (selector: string, content: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', description);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:url"]', currentUrl);
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', description);

    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', currentUrl);
  }, [pathname]);

  return null;
};

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [systemDark, setSystemDark] = useState(
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  useEffect(() => {
    void ensureDbInitialized().then(async () => {
      const savedTheme = await getSetting<ThemeMode>('theme', 'light');
      setTheme(savedTheme);
    });

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  const isDarkResolved = theme === 'dark' || (theme === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkResolved);
  }, [isDarkResolved]);

  // Background heartbeat checking due reminders while app is open
  useEffect(() => {
    const checkReminders = async () => {
      try {
        const now = Date.now();
        const due = await db.reminders
          .where('dueAt')
          .belowOrEqual(now)
          .filter((r) => r.status !== 'done' && r.notifiedAt === null)
          .toArray();

        for (const r of due) {
          await platform.notifications.show({
            title: r.title,
            body: r.notes || 'Scheduled reminder from Kazi Desk',
            tag: r.id,
          });
          await db.reminders.update(r.id, { notifiedAt: now });
        }
      } catch {
        // Ignore transient db lock
      }
    };

    return platform.backgroundTasks.registerHeartbeat(() => {
      void checkReminders();
    }, 15000);
  }, []);

  const handleThemeChange = async (next: ThemeMode) => {
    setTheme(next);
    await setSetting('theme', next);
  };

  const handleToggleTheme = () => {
    const next: ThemeMode = isDarkResolved ? 'light' : 'dark';
    void handleThemeChange(next);
  };

  return (
    <I18nProvider>
      <VaultProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <SeoSync />
          <Routes>
            <Route
              element={
                <AppLayout
                  theme={theme}
                  isDarkResolved={isDarkResolved}
                  onToggleTheme={handleToggleTheme}
                >
                  <Suspense fallback={<PageLoader />}>
                    <Outlet />
                  </Suspense>
                </AppLayout>
              }
            >
              <Route path="/" element={<Dashboard />} />
              <Route path="/dashboard" element={<Navigate to="/" replace />} />

              {/* File Tools */}
              <Route path="/files/pdf" element={<PdfStudio />} />
              <Route path="/files/image-compressor" element={<ImageCompressor />} />
              <Route path="/files/converters" element={<FormatConverters />} />
              <Route path="/files/batch-renamer" element={<BatchRenamer />} />
              <Route path="/files/folder-organizer" element={<FolderOrganizer />} />
              <Route path="/files/duplicate-finder" element={<DuplicateFinder />} />

              {/* Capture */}
              <Route path="/capture/scanner" element={<DocumentScanner />} />
              <Route path="/capture/ocr" element={<OcrExtractor />} />
              <Route path="/capture/screen-recorder" element={<ScreenRecorder />} />
              <Route path="/capture/audio-recorder" element={<AudioRecorder />} />
              <Route path="/capture/screenshot" element={<ScreenshotAnnotator />} />

              {/* Time & Planning */}
              <Route path="/planning/reminders" element={<Reminders />} />
              <Route path="/planning/focus-timer" element={<FocusTimer />} />
              <Route path="/planning/timetable" element={<WeeklyTimetable />} />
              <Route path="/planning/exams" element={<ExamPlanner />} />
              <Route path="/planning/backup" element={<FolderBackup />} />

              {/* Personal Records */}
              <Route path="/records/notes" element={<NotesTodos />} />
              <Route path="/records/gpa" element={<GpaTracker />} />
              <Route path="/records/vault" element={<PasswordVault />} />
              <Route path="/records/budget" element={<BudgetTracker />} />
              <Route path="/records/doc-safe" element={<DocumentSafe />} />

              {/* Precision Tools */}
              <Route path="/precision/calculators" element={<Calculators />} />
              <Route path="/precision/units" element={<UnitConverter />} />
              <Route path="/precision/citations" element={<CitationManager />} />
              <Route path="/precision/flashcards" element={<Flashcards />} />
              <Route path="/precision/invoices" element={<InvoicesReceipts />} />
              <Route path="/precision/kandle" element={<KandleReader />} />

              <Route
                path="/settings"
                element={
                  <SettingsPage
                    theme={theme}
                    onThemeChange={(m) => void handleThemeChange(m)}
                  />
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </VaultProvider>
    </I18nProvider>
  );
}
