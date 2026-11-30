import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, HardDrive, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { WORLD_CURRENCIES } from '../../lib/currencies';
import { formatBytes } from '../../lib/formatters';
import { useI18n } from '../../lib/i18n';
import { platform } from '../../platform';
import { exportEncryptedBackup, importEncryptedBackup } from '../../store/backup';
import {
  clearAllLocalData,
  db,
  getSetting,
  setSetting,
  type CurrencyCode,
  type LanguageCode,
  type ThemeMode,
} from '../../store/db';

interface SettingsPageProps {
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ theme, onThemeChange }) => {
  const { language, setLanguage, t } = useI18n();
  const [currency, setCurrency] = useState<CurrencyCode>('USD');

  const [exportPass, setExportPass] = useState('');
  const [importPass, setImportPass] = useState('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [busyBackup, setBusyBackup] = useState(false);

  const [storageInfo, setStorageInfo] = useState<{ usage: number; quota: number } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const counts = useLiveQuery(async () => {
    const [notes, todos, reminders, sessions, courses, transactions, invoices, flashcards, safeDocs, vaultEntries] =
      await Promise.all([
        db.notes.count(),
        db.todos.count(),
        db.reminders.count(),
        db.focusSessions.count(),
        db.courses.count(),
        db.budgetTransactions.count(),
        db.invoices.count(),
        db.flashcards.count(),
        db.safeDocuments.count(),
        db.vaultEntries.count(),
      ]);
    return {
      notes,
      todos,
      reminders,
      sessions,
      courses,
      transactions,
      invoices,
      flashcards,
      safeDocs,
      vaultEntries,
    };
  }, []);

  useEffect(() => {
    getSetting<CurrencyCode>('currency', 'USD').then(setCurrency);
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((est) => {
        setStorageInfo({
          usage: est.usage ?? 0,
          quota: est.quota ?? 0,
        });
      });
    }
  }, []);

  const handleCurrencyChange = async (next: CurrencyCode) => {
    setCurrency(next);
    await setSetting('currency', next);
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupMessage(null);
    setBusyBackup(true);
    try {
      const blob = await exportEncryptedBackup(exportPass);
      const dateStamp = new Date().toISOString().slice(0, 10);
      await platform.fileSystem.saveBlob(blob, `kazi-desk-backup-${dateStamp}.kazibackup`);
      setExportPass('');
      setBackupMessage({
        type: 'ok',
        text: 'Encrypted backup downloaded (AES-GCM 256-bit, PBKDF2 310,000 iterations).',
      });
    } catch (err) {
      setBackupMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Export failed.',
      });
    } finally {
      setBusyBackup(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      setBackupMessage({ type: 'err', text: 'Select a .kazibackup file first.' });
      return;
    }
    setBackupMessage(null);
    setBusyBackup(true);
    try {
      const res = await importEncryptedBackup(importFile, importPass);
      setImportPass('');
      setImportFile(null);
      setBackupMessage({
        type: 'ok',
        text: `Backup restored cleanly (${res.restoredCount} local records imported).`,
      });
    } catch (err) {
      setBackupMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Restore failed.',
      });
    } finally {
      setBusyBackup(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t('settingsTitle')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Customize appearance, language, default currency, encrypted backups, and local storage.
        </p>
      </div>

      {/* Preferences */}
      <div className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('appearance')}
          </label>
          <select
            value={theme}
            onChange={(e) => onThemeChange(e.target.value as ThemeMode)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">System default</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('language')}
          </label>
          <select
            value={language}
            onChange={(e) => void setLanguage(e.target.value as LanguageCode)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            {t('currency')}
          </label>
          <select
            value={currency}
            onChange={(e) => void handleCurrencyChange(e.target.value as CurrencyCode)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {WORLD_CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Encrypted Backup Export / Import */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-blue-600 dark:text-blue-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('backupTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Export or restore all IndexedDB records in a single AES-GCM encrypted file derived with PBKDF2 (310,000 iterations).
            </p>
          </div>
        </div>

        {backupMessage && (
          <div
            role="status"
            className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
              backupMessage.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300'
            }`}
          >
            {backupMessage.text}
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <form onSubmit={handleExport} className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t('exportBackup')}
            </h3>
            <input
              type="password"
              required
              minLength={6}
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              placeholder="Backup passphrase (min 6 chars)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busyBackup}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export .kazibackup
            </button>
          </form>

          <form onSubmit={handleImport} className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t('importBackup')}
            </h3>
            <input
              type="file"
              accept=".kazibackup,application/json"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-medium dark:text-slate-300 dark:file:bg-slate-800"
            />
            <input
              type="password"
              required
              value={importPass}
              onChange={(e) => setImportPass(e.target.value)}
              placeholder="Enter backup passphrase"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={busyBackup}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-100 dark:text-slate-900"
            >
              <Upload className="h-3.5 w-3.5" />
              Restore Encrypted Backup
            </button>
          </form>
        </div>
      </div>

      {/* Storage Usage + Clear All Data */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HardDrive className="h-5 w-5 text-slate-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('storageUsage')}
              </h2>
              <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {storageInfo
                  ? `${formatBytes(storageInfo.usage)} used of ${formatBytes(storageInfo.quota)} browser quota`
                  : 'IndexedDB local storage active'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/30 dark:text-red-400 dark:hover:bg-red-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t('clearData')}
          </button>
        </div>

        {counts && (
          <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-5 dark:border-slate-800">
            <div>
              <span className="text-slate-500">Notes &amp; To-Dos</span>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                {counts.notes + counts.todos}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Reminders</span>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">{counts.reminders}</p>
            </div>
            <div>
              <span className="text-slate-500">Budget &amp; Invoices</span>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                {counts.transactions + counts.invoices}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Vault &amp; Safe</span>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                {counts.vaultEntries + counts.safeDocs}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Flashcards &amp; Courses</span>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums">
                {counts.flashcards + counts.courses}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Clear Data Modal */}
      {confirmClearOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-data-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3
              id="clear-data-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Clear all local data?
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              This permanently removes all notes, to-dos, reminders, focus history, courses, and settings from this browser. Export a backup first if needed.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await clearAllLocalData();
                  setConfirmClearOpen(false);
                  setBackupMessage({ type: 'ok', text: 'All local data has been cleared.' });
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                Delete Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
