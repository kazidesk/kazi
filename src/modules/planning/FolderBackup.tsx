import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { CheckCircle2, FolderInput, FolderSync, Monitor, ShieldAlert } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { formatBytes } from '../../lib/formatters';
import { platform } from '../../platform';

interface ScannedFile {
  relativePath: string;
  size: number;
  lastModified: number;
  file: File;
}

interface FsWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

async function scanDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
): Promise<ScannedFile[]> {
  const results: ScannedFile[] = [];
  const entries = (dirHandle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
  for await (const handle of entries) {
    const rel = prefix ? `${prefix}/${handle.name}` : handle.name;
    if (handle.kind === 'file') {
      const f = await (handle as FileSystemFileHandle).getFile();
      results.push({
        relativePath: rel,
        size: f.size,
        lastModified: f.lastModified,
        file: f,
      });
    } else if (handle.kind === 'directory') {
      const nested = await scanDirectoryHandle(handle as FileSystemDirectoryHandle, rel);
      results.push(...nested);
    }
  }
  return results;
}

async function writeRelativeFile(
  destRoot: FileSystemDirectoryHandle,
  relPath: string,
  file: File,
) {
  const parts = relPath.split('/').filter(Boolean);
  let dir = destRoot;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i], { create: true });
  }
  const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(file);
  await writable.close();
}

export const FolderBackup: React.FC = () => {
  const [sourceName, setSourceName] = useState<string>('');
  const [sourceFiles, setSourceFiles] = useState<ScannedFile[]>([]);
  const [destHandle, setDestHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [destName, setDestName] = useState<string>('');
  const [destIndex, setDestIndex] = useState<Map<string, { size: number; lastModified: number }>>(
    new Map(),
  );
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const pickSourceFolder = async () => {
    setError(null);
    setSummary(null);
    const w = window as FsWindow;
    if (!w.showDirectoryPicker) {
      setError(
        'Direct folder picking requires Chrome/Edge or the Windows desktop app. You can drop files below to create an incremental ZIP snapshot.',
      );
      return;
    }
    try {
      const handle = await w.showDirectoryPicker({ mode: 'read' });
      const files = await scanDirectoryHandle(handle);
      setSourceName(handle.name);
      setSourceFiles(files);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(
        'Folder access was blocked in this embedded browser frame. Drop files below to create a backup ZIP archive instead.',
      );
    }
  };

  const pickDestinationFolder = async () => {
    setError(null);
    setSummary(null);
    const w = window as FsWindow;
    if (!w.showDirectoryPicker) {
      setError('Direct destination writing requires Chrome/Edge outside a sandboxed frame or the desktop app.');
      return;
    }
    try {
      const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
      const existing = await scanDirectoryHandle(handle);
      const map = new Map<string, { size: number; lastModified: number }>();
      existing.forEach((f) => map.set(f.relativePath, { size: f.size, lastModified: f.lastModified }));
      setDestHandle(handle);
      setDestName(handle.name);
      setDestIndex(map);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Could not open destination folder with write access. Use Download Backup ZIP below.');
    }
  };

  const diffFiles = useMemo(() => {
    return sourceFiles.filter((src) => {
      const existing = destIndex.get(src.relativePath);
      if (!existing) return true; // new file
      return existing.size !== src.size || src.lastModified > existing.lastModified + 1000;
    });
  }, [sourceFiles, destIndex]);

  const runDirectBackup = async () => {
    if (!destHandle || diffFiles.length === 0) return;
    setRunning(true);
    setProgress(0);
    setError(null);
    setSummary(null);
    try {
      for (let i = 0; i < diffFiles.length; i++) {
        await writeRelativeFile(destHandle, diffFiles[i].relativePath, diffFiles[i].file);
        setProgress(Math.round(((i + 1) / diffFiles.length) * 100));
      }
      const updated = new Map(destIndex);
      diffFiles.forEach((f) =>
        updated.set(f.relativePath, { size: f.size, lastModified: f.lastModified }),
      );
      setDestIndex(updated);
      setSummary(`Copied ${diffFiles.length} new or modified files to "${destName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed while writing backup files.');
    } finally {
      setRunning(false);
    }
  };

  const downloadZipBackup = async () => {
    const list = diffFiles.length > 0 ? diffFiles : sourceFiles;
    if (list.length === 0) return;
    setRunning(true);
    setProgress(10);
    try {
      const zip = new JSZip();
      list.forEach((item) => {
        zip.file(item.relativePath, item.file);
      });
      const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
        setProgress(Math.round(meta.percent));
      });
      const stamp = new Date().toISOString().slice(0, 10);
      await platform.fileSystem.saveBlob(blob, `backup-${sourceName || 'files'}-${stamp}.zip`);
      setSummary(`Exported ${list.length} files to backup ZIP archive.`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Folder Backup
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Compare source and destination folders locally and copy only new or changed files.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Monitor className="h-3.5 w-3.5" />
          <span>Scheduled background sync: Full support in desktop version</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">1. Source Folder</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {sourceName
              ? `Selected: ${sourceName} (${sourceFiles.length} files)`
              : 'Pick a local folder to back up.'}
          </p>
          <button
            type="button"
            onClick={pickSourceFolder}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            <FolderInput className="h-4 w-4" />
            Choose Source Folder
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">2. Backup Destination</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {destName
              ? `Destination: ${destName} (${destIndex.size} existing files)`
              : 'Pick a destination folder (USB drive, external disk, or folder).'}
          </p>
          <button
            type="button"
            onClick={pickDestinationFolder}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FolderSync className="h-4 w-4" />
            Choose Destination Folder
          </button>
        </div>
      </div>

      <DropZone
        multiple
        compact
        onFiles={(files) => {
          setSourceName('dropped-files');
          setSourceFiles(
            files.map((f) => ({
              relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
              size: f.size,
              lastModified: f.lastModified,
              file: f,
            })),
          );
        }}
        title="Or drop files here to prepare a backup ZIP"
        subtitle="Fallback when direct folder write is unavailable in your browser."
      />

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{summary}</span>
        </div>
      )}

      {sourceFiles.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold">
                Changes Detected: {diffFiles.length} of {sourceFiles.length} files
              </h2>
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                Total size to copy: {formatBytes(diffFiles.reduce((s, f) => s + f.size, 0))}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {destHandle && (
                <button
                  type="button"
                  disabled={running || diffFiles.length === 0}
                  onClick={runDirectBackup}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Sync {diffFiles.length} Files to Folder
                </button>
              )}
              <button
                type="button"
                disabled={running}
                onClick={downloadZipBackup}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Download Incremental ZIP
              </button>
            </div>
          </div>

          {running && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {diffFiles.slice(0, 100).map((f) => (
              <div key={f.relativePath} className="flex items-center justify-between py-2">
                <span className="truncate font-mono">{f.relativePath}</span>
                <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                  {formatBytes(f.size)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
