import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderInput,
  Monitor,
  Save,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

interface RenameItem {
  id: string;
  file: File;
  parentHandle: FileSystemDirectoryHandle | null;
  originalName: string;
  relativePath: string;
}

interface FsWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

type CaseTransform = 'none' | 'lower' | 'upper' | 'title' | 'kebab' | 'snake';

function splitExt(filename: string): { stem: string; ext: string } {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return { stem: filename, ext: '' };
  return { stem: filename.slice(0, dot), ext: filename.slice(dot) };
}

function applyCase(text: string, mode: CaseTransform): string {
  if (mode === 'none') return text;
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'title') {
    return text.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  }
  if (mode === 'kebab') {
    return text
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function readDirTopLevel(dirHandle: FileSystemDirectoryHandle): Promise<RenameItem[]> {
  const items: RenameItem[] = [];
  const entries = (dirHandle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
  for await (const handle of entries) {
    if (handle.kind === 'file') {
      const f = await (handle as FileSystemFileHandle).getFile();
      items.push({
        id: crypto.randomUUID(),
        file: f,
        parentHandle: dirHandle,
        originalName: f.name,
        relativePath: f.name,
      });
    }
  }
  items.sort((a, b) => a.originalName.localeCompare(b.originalName));
  return items;
}

export const BatchRenamer: React.FC = () => {
  const [items, setItems] = useState<RenameItem[]>([]);
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // Rules
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [caseMode, setCaseMode] = useState<CaseTransform>('none');
  const [addNumbering, setAddNumbering] = useState(false);
  const [startNumber, setStartNumber] = useState(1);
  const [padDigits, setPadDigits] = useState(3);
  const [addDate, setAddDate] = useState(false);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const todayStamp = new Date().toISOString().slice(0, 10);

  const previewRows = useMemo(() => {
    let regexError: string | null = null;
    let matcher: RegExp | null = null;
    if (findText && useRegex) {
      try {
        matcher = new RegExp(findText, 'g');
      } catch (err) {
        regexError = err instanceof Error ? err.message : 'Invalid regular expression';
      }
    }

    const nameCounts = new Map<string, number>();
    const rows = items.map((item, idx) => {
      const { stem, ext } = splitExt(item.originalName);
      let nextStem = stem;

      if (findText) {
        if (useRegex && matcher) {
          nextStem = nextStem.replace(matcher, replaceText);
        } else if (!useRegex) {
          nextStem = nextStem.split(findText).join(replaceText);
        }
      }

      nextStem = applyCase(nextStem, caseMode);

      const parts: string[] = [];
      if (prefix) parts.push(prefix);
      if (addDate) parts.push(todayStamp);
      parts.push(nextStem || 'file');
      if (suffix) parts.push(suffix);
      if (addNumbering) {
        parts.push(String(startNumber + idx).padStart(padDigits, '0'));
      }

      const finalName = `${parts.join('')}${ext}`;
      nameCounts.set(finalName, (nameCounts.get(finalName) ?? 0) + 1);
      return { item, finalName };
    });

    return {
      regexError,
      rows: rows.map((r) => ({
        ...r,
        hasConflict: (nameCounts.get(r.finalName) ?? 0) > 1,
      })),
    };
  }, [
    items,
    prefix,
    suffix,
    findText,
    replaceText,
    useRegex,
    caseMode,
    addNumbering,
    startNumber,
    padDigits,
    addDate,
    todayStamp,
  ]);

  const hasAnyConflict = previewRows.rows.some((r) => r.hasConflict);

  const pickFolder = async () => {
    setError(null);
    setStatusMsg(null);
    const w = window as FsWindow;
    if (!w.showDirectoryPicker) {
      setError('Direct folder renaming is unavailable in this browser. Drop files below to download renamed files as a ZIP.');
      return;
    }
    try {
      const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
      const loaded = await readDirTopLevel(handle);
      setDirHandle(handle);
      setItems(loaded);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Folder access was blocked in this embedded frame. Drop files below to export renamed files as ZIP.');
    }
  };

  const applyDirectRename = async () => {
    if (!dirHandle || hasAnyConflict || previewRows.rows.length === 0) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setProgress(0);
    let renamed = 0;

    try {
      for (let i = 0; i < previewRows.rows.length; i++) {
        const { item, finalName } = previewRows.rows[i];
        if (finalName !== item.originalName && item.parentHandle) {
          const targetHandle = await item.parentHandle.getFileHandle(finalName, { create: true });
          const writable = await targetHandle.createWritable();
          await writable.write(item.file);
          await writable.close();
          await item.parentHandle.removeEntry(item.originalName);
          renamed++;
        }
        setProgress(Math.round(((i + 1) / previewRows.rows.length) * 100));
      }
      const reloaded = await readDirTopLevel(dirHandle);
      setItems(reloaded);
      setStatusMsg(`Renamed ${renamed} file(s) directly inside "${dirHandle.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed while renaming files.');
    } finally {
      setBusy(false);
    }
  };

  const downloadRenamedZip = async () => {
    if (hasAnyConflict || previewRows.rows.length === 0) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setProgress(10);
    try {
      const zip = new JSZip();
      previewRows.rows.forEach(({ item, finalName }) => {
        zip.file(finalName, item.file);
      });
      const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
        setProgress(Math.round(meta.percent));
      });
      await platform.fileSystem.saveBlob(blob, 'renamed-files.zip');
      await recordRecentFile('renamed-files.zip', 'batch-renamer', 'Batch Renamer', blob.size);
      setStatusMsg(`Downloaded renamed-files.zip with ${previewRows.rows.length} files.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Batch File Renamer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Rename multiple files at once with prefix, suffix, sequential numbering, dates, find/replace, and case rules.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Monitor className="h-3.5 w-3.5" />
          <span>Full in-place subfolder access in desktop version</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={pickFolder}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
        >
          <FolderInput className="h-4 w-4" />
          Pick Folder (Direct Rename)
        </button>
        <span className="text-xs text-slate-500">or drop multiple files below to export as ZIP</span>
      </div>

      <DropZone
        multiple
        compact
        onFiles={(files) => {
          setDirHandle(null);
          setItems(
            files.map((f) => ({
              id: crypto.randomUUID(),
              file: f,
              parentHandle: null,
              originalName: f.name,
              relativePath: f.name,
            })),
          );
          setStatusMsg(null);
        }}
        title="Drop files to rename"
        subtitle="Preview changes live before applying or downloading."
      />

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Rules Grid */}
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Prefix</label>
          <input
            type="text"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
            placeholder="e.g. invoice-"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Suffix</label>
          <input
            type="text"
            value={suffix}
            onChange={(e) => setSuffix(e.target.value)}
            placeholder="e.g. -final"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Find
          </label>
          <input
            type="text"
            value={findText}
            onChange={(e) => setFindText(e.target.value)}
            placeholder="Text or regex..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Replace With
          </label>
          <input
            type="text"
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            placeholder="Replacement..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Change Case</label>
          <select
            value={caseMode}
            onChange={(e) => setCaseMode(e.target.value as CaseTransform)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="none">Keep original case</option>
            <option value="lower">lowercase</option>
            <option value="upper">UPPERCASE</option>
            <option value="title">Title Case</option>
            <option value="kebab">kebab-case</option>
            <option value="snake">snake_case</option>
          </select>
        </div>

        <div className="flex flex-col justify-end gap-2 text-xs">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={useRegex} onChange={(e) => setUseRegex(e.target.checked)} />
            Use Regex in Find
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={addDate} onChange={(e) => setAddDate(e.target.checked)} />
            Prepend Date ({todayStamp})
          </label>
        </div>

        <div className="flex flex-col justify-end gap-2 text-xs">
          <label className="inline-flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              checked={addNumbering}
              onChange={(e) => setAddNumbering(e.target.checked)}
            />
            Append Sequential Numbering
          </label>
          {addNumbering && (
            <div className="flex items-center gap-2">
              <span>Start:</span>
              <input
                type="number"
                value={startNumber}
                onChange={(e) => setStartNumber(Number(e.target.value))}
                className="w-16 rounded border border-slate-300 px-2 py-0.5 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
              <span>Digits:</span>
              <input
                type="number"
                min={1}
                max={6}
                value={padDigits}
                onChange={(e) => setPadDigits(Number(e.target.value))}
                className="w-14 rounded border border-slate-300 px-2 py-0.5 font-mono dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}
        </div>
      </div>

      {previewRows.regexError && (
        <p className="text-xs text-red-600 dark:text-red-400">Regex error: {previewRows.regexError}</p>
      )}

      {items.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Live Preview ({items.length} files)</h2>
              {hasAnyConflict && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  Duplicate output filenames detected. Enable numbering or adjust rules to resolve conflicts.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {dirHandle && (
                <button
                  type="button"
                  disabled={busy || hasAnyConflict}
                  onClick={applyDirectRename}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Apply Direct Rename
                </button>
              )}
              <button
                type="button"
                disabled={busy || hasAnyConflict}
                onClick={downloadRenamedZip}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download Renamed ZIP
              </button>
            </div>
          </div>

          {busy && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}

          <div className="max-h-96 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <tr>
                  <th className="px-4 py-2.5">Original Name</th>
                  <th className="px-4 py-2.5">New Name</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono dark:divide-slate-800">
                {previewRows.rows.map(({ item, finalName, hasConflict }) => (
                  <tr key={item.id}>
                    <td className="px-4 py-2 text-slate-500">{item.originalName}</td>
                    <td
                      className={`px-4 py-2 font-medium ${
                        hasConflict
                          ? 'text-red-600 dark:text-red-400'
                          : finalName !== item.originalName
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {finalName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
